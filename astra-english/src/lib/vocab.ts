import { asc, eq, lte } from "drizzle-orm";
import { createEmptyCard, fsrs, type Card as FsrsCard, type Grade } from "ts-fsrs";
import { getDb } from "@/db";
import { flashcards, reviewLog, vocabulary } from "@/db/schema";
import { getUnit } from "@/lib/curriculum";
import { getConfig } from "@/lib/config";
import { BudgetBlockedError, UpstreamError } from "@/lib/errors";
import { chat, synthesize } from "@/lib/openai";
import { chatCost, checkBudget, costOf, recordUsage } from "@/lib/usage";

const scheduler = fsrs();

const ENGLISH_WORD = /^[a-z][a-z' -]+$/i;

// Generous enough for any dictionary word or example sentence, but short enough
// that a misbehaving client can't turn this into an open-ended TTS endpoint.
const MAX_AUDIO_TEXT_LENGTH = 300;

export type NewWord = {
  word: string;
  translationUk: string;
  exampleEn: string;
  unitId?: string | null;
  ipa?: string | null;
};

export type DueCard = {
  flashcardId: number;
  word: string;
  translationUk: string;
  exampleEn: string;
  ipa: string | null;
};

function serializeCard(card: FsrsCard): Record<string, unknown> {
  return JSON.parse(JSON.stringify(card)) as Record<string, unknown>;
}

function reviveCard(state: unknown): FsrsCard {
  const raw = state as Record<string, unknown>;
  return {
    ...(raw as unknown as FsrsCard),
    due: new Date(raw.due as string),
    last_review: raw.last_review ? new Date(raw.last_review as string) : undefined,
  } as FsrsCard;
}

export async function addWords(words: NewWord[]): Promise<number> {
  const db = await getDb();
  let added = 0;
  const seen = new Set<string>();
  for (const w of words) {
    const word = w.word.trim().toLowerCase();
    if (!ENGLISH_WORD.test(word) || seen.has(word)) continue;
    seen.add(word);
    const existing = await db.select().from(vocabulary).where(eq(vocabulary.word, word));
    if (existing.length) continue;
    const [row] = await db
      .insert(vocabulary)
      .values({
        word,
        translationUk: w.translationUk,
        exampleEn: w.exampleEn,
        unitId: w.unitId ?? null,
        ipa: w.ipa ?? null,
      })
      .returning();
    const card = createEmptyCard(new Date());
    await db.insert(flashcards).values({
      vocabularyId: row.id,
      fsrsState: serializeCard(card),
      due: card.due,
    });
    added++;
  }
  return added;
}

export async function getDueCards(now = new Date()): Promise<DueCard[]> {
  const db = await getDb();
  const rows = await db
    .select({
      flashcardId: flashcards.id,
      word: vocabulary.word,
      translationUk: vocabulary.translationUk,
      exampleEn: vocabulary.exampleEn,
      ipa: vocabulary.ipa,
    })
    .from(flashcards)
    .innerJoin(vocabulary, eq(flashcards.vocabularyId, vocabulary.id))
    .where(lte(flashcards.due, now))
    .orderBy(asc(flashcards.due));
  return rows;
}

export async function getDueCount(now = new Date()): Promise<number> {
  return (await getDueCards(now)).length;
}

export async function reviewCard(
  flashcardId: number,
  rating: 1 | 2 | 3 | 4,
): Promise<{ nextDue: Date }> {
  const db = await getDb();
  const [row] = await db.select().from(flashcards).where(eq(flashcards.id, flashcardId));
  if (!row) throw new Error("card_not_found");
  const now = new Date();
  const { card } = scheduler.next(reviveCard(row.fsrsState), now, rating as Grade);
  await db
    .update(flashcards)
    .set({ fsrsState: serializeCard(card), due: card.due })
    .where(eq(flashcards.id, flashcardId));
  await db.insert(reviewLog).values({ flashcardId, rating });
  return { nextDue: card.due };
}

/**
 * Add report newWords: unit vocabulary is used as-is; the rest is enriched
 * with one batched fast-model call (translation + example). Words that can't
 * be enriched are skipped.
 */
export async function addWordsFromReport(
  newWords: string[],
  unitId: string | null,
): Promise<number> {
  const clean = [...new Set(newWords.map((w) => w.trim().toLowerCase()))].filter((w) =>
    ENGLISH_WORD.test(w),
  );
  if (!clean.length) return 0;

  const unitVocab = (() => {
    if (!unitId) return [];
    try {
      return getUnit(unitId).vocabulary;
    } catch {
      return [];
    }
  })();

  const toAdd: NewWord[] = [];
  const unknown: string[] = [];
  for (const word of clean) {
    const fromUnit = unitVocab.find((v) => v.word.toLowerCase() === word);
    if (fromUnit) {
      toAdd.push({
        word,
        translationUk: fromUnit.translationUk,
        exampleEn: fromUnit.exampleEn,
        unitId,
      });
    } else {
      unknown.push(word);
    }
  }

  if (unknown.length) {
    try {
      const res = await chat({
        tier: "fast",
        json: true,
        messages: [
          {
            role: "user",
            content: [
              "For each English word, give a Ukrainian translation and one short example sentence.",
              `Words: ${unknown.join(", ")}`,
              'Return ONLY JSON: {"words": [{"word": "...", "translationUk": "...", "exampleEn": "..."}]}',
            ].join("\n"),
          },
        ],
      });
      const cfg = await getConfig();
      await recordUsage(
        "chat_fast",
        res.tokensIn + res.tokensOut,
        chatCost("fast", res.tokensIn, res.tokensOut, cfg),
      );
      const data = JSON.parse(res.text) as { words?: NewWord[] };
      for (const w of data.words ?? []) {
        if (w.word && w.translationUk && w.exampleEn) {
          toAdd.push({ ...w, unitId });
        }
      }
    } catch {
      // enrichment failed: skip unknown words rather than storing empty entries
    }
  }

  return addWords(toAdd);
}

/**
 * Synthesizes spoken audio (teacher's voice) for a dictionary word or example
 * phrase, for the "🔊 Прослухати" button in the Словник. Not cached: words are
 * short, so the per-click TTS cost is a fraction of a cent, and the existing
 * daily/monthly spend cap (same one lessons respect) still protects the budget.
 */
export async function getWordAudio(rawText: string): Promise<string> {
  const text = rawText.trim();
  if (!text) throw new Error("bad_request");
  if (text.length > MAX_AUDIO_TEXT_LENGTH) throw new Error("bad_request");

  const budget = await checkBudget();
  if (budget !== "ok") throw new BudgetBlockedError(budget);

  const cfg = await getConfig();
  let speech: { audio: Buffer; chars: number };
  try {
    speech = await synthesize(text, { voice: cfg.voice.name, speed: cfg.voice.speed });
  } catch {
    throw new UpstreamError("tts failed");
  }
  await recordUsage("tts", speech.chars, costOf("tts", speech.chars, cfg));
  return speech.audio.toString("base64");
}
