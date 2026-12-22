import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { learnerProfile, lessons, settings as settingsTable, studyPlans, utterances } from "@/db/schema";
import { getConfig, setSetting } from "@/lib/config";
import { chat, synthesize, transcribe, type ChatMessage } from "@/lib/openai";
import { chatCost, costOf, kyivDate, recordUsage } from "@/lib/usage";
import { UpstreamError } from "@/lib/lesson-service";

export const DIAGNOSTIC_UNIT = "diagnostic";
const TOTAL_QUESTIONS = 7;

export type DiagLevel = "A1" | "A2" | "B1" | "B2";

// A1/A2 both start at the beginning of the A2 track. B1 and B2 now both have
// full written content (units.json), so a student graded at that level starts
// directly in their own level's units instead of being parked in A2.
const LEVEL_START_UNIT: Record<DiagLevel, string> = {
  A1: "a2-01",
  A2: "a2-01",
  B1: "b1-01",
  B2: "b2-01",
};

const MIN_ANSWERS_TO_GRADE = 4;

const INTERVIEW_SYSTEM = [
  "You are Emma, a warm British English teacher running a short spoken level check with a Ukrainian teenage student.",
  "Ask one question at a time, starting very easy (name, family, hobbies) and getting gradually harder (past events, opinions, hypotheticals).",
  "Never correct mistakes during the interview. Keep every reply to at most 2 sentences and always end with the next question.",
  `Ask about ${TOTAL_QUESTIONS} questions in total.`,
].join("\n");

async function recordChatUsage(tier: "fast" | "smart", tokensIn: number, tokensOut: number) {
  const cfg = await getConfig();
  await recordUsage(
    tier === "fast" ? "chat_fast" : "chat_smart",
    tokensIn + tokensOut,
    chatCost(tier, tokensIn, tokensOut, cfg),
  );
}

async function getDiagLesson() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(lessons)
    .where(and(eq(lessons.unitId, DIAGNOSTIC_UNIT), eq(lessons.status, "active")))
    .orderBy(desc(lessons.id))
    .limit(1);
  return rows[0] ?? null;
}

export async function existingProfile() {
  const db = await getDb();
  const rows = await db.select().from(learnerProfile).orderBy(desc(learnerProfile.id)).limit(1);
  return rows[0] ?? null;
}

export async function startDiagnostics(): Promise<
  | { done: true; level: string }
  | { done: false; questionText: string; audioB64: string | null; answered: number }
> {
  const profile = await existingProfile();
  if (profile) return { done: true, level: profile.level };

  const db = await getDb();
  const active = await getDiagLesson();
  if (active) {
    const history = await db
      .select()
      .from(utterances)
      .where(eq(utterances.lessonId, active.id))
      .orderBy(asc(utterances.id));
    const lastTeacher = [...history].reverse().find((u) => u.role === "teacher");
    return {
      done: false,
      questionText: lastTeacher?.text ?? "",
      audioB64: null,
      answered: history.filter((u) => u.role === "student").length,
    };
  }

  let first: { text: string; tokensIn: number; tokensOut: number };
  let audio: { audio: Buffer; chars: number };
  try {
    first = await chat({
      tier: "fast",
      messages: [
        { role: "system", content: INTERVIEW_SYSTEM },
        {
          role: "user",
          content:
            "Start the level check: greet the student in one friendly sentence and ask the first, very easy question.",
        },
      ],
    });
    const cfg = await getConfig();
    audio = await synthesize(first.text, { voice: cfg.voice.name, speed: cfg.voice.speed });
  } catch {
    throw new UpstreamError("diagnostics start failed");
  }
  await recordChatUsage("fast", first.tokensIn, first.tokensOut);
  const cfg = await getConfig();
  await recordUsage("tts", audio.chars, costOf("tts", audio.chars, cfg));

  const [lesson] = await db
    .insert(lessons)
    .values({
      date: kyivDate(new Date()),
      unitId: DIAGNOSTIC_UNIT,
      mode: "diagnostic",
      status: "active",
      planJson: { items: [] },
    })
    .returning();
  await db.insert(utterances).values({ lessonId: lesson.id, role: "teacher", text: first.text });

  return {
    done: false,
    questionText: first.text,
    audioB64: audio.audio.toString("base64"),
    answered: 0,
  };
}

export async function diagnosticsTurn(
  audio: Buffer,
  mime: string,
): Promise<
  | {
      studentText: string;
      questionText: string;
      audioB64: string;
      answered: number;
      total: number;
    }
  | { empty: true; promptUk: string }
> {
  const lesson = await getDiagLesson();
  if (!lesson) throw new Error("diagnostics_not_started");
  const db = await getDb();

  let stt: { text: string; seconds: number };
  try {
    stt = await transcribe(audio, mime);
  } catch {
    throw new UpstreamError("stt failed");
  }
  const cfg = await getConfig();
  await recordUsage("stt", stt.seconds / 60, costOf("stt", stt.seconds / 60, cfg));

  // Noise, a cough or a breath: don't count it as an answer, don't spend on chat/TTS.
  if (stt.text.trim().length < 2) {
    return { empty: true, promptUk: "Я тебе не почула. Спробуй ще раз, говори трохи гучніше." };
  }

  const history = await db
    .select()
    .from(utterances)
    .where(eq(utterances.lessonId, lesson.id))
    .orderBy(asc(utterances.id));

  const messages: ChatMessage[] = [
    { role: "system", content: INTERVIEW_SYSTEM },
    ...history.map((u) => ({
      role: (u.role === "student" ? "user" : "assistant") as "user" | "assistant",
      content: u.text,
    })),
    { role: "user", content: stt.text },
  ];

  let reply: { text: string; tokensIn: number; tokensOut: number };
  let speech: { audio: Buffer; chars: number };
  try {
    reply = await chat({ tier: "fast", messages });
    speech = await synthesize(reply.text, { voice: cfg.voice.name, speed: cfg.voice.speed });
  } catch {
    throw new UpstreamError("diagnostics turn failed");
  }
  await recordChatUsage("fast", reply.tokensIn, reply.tokensOut);
  await recordUsage("tts", speech.chars, costOf("tts", speech.chars, cfg));

  await db.insert(utterances).values([
    { lessonId: lesson.id, role: "student", text: stt.text },
    { lessonId: lesson.id, role: "teacher", text: reply.text },
  ]);

  const answered = history.filter((u) => u.role === "student").length + 1;
  return {
    studentText: stt.text,
    questionText: reply.text,
    audioB64: speech.audio.toString("base64"),
    answered,
    total: TOTAL_QUESTIONS,
  };
}

export async function finishDiagnostics(): Promise<{ level: DiagLevel; skillNotesUk: string }> {
  const lesson = await getDiagLesson();
  if (!lesson) throw new Error("diagnostics_not_started");
  const db = await getDb();

  const rows = await db
    .select()
    .from(utterances)
    .where(eq(utterances.lessonId, lesson.id))
    .orderBy(asc(utterances.id));

  if (rows.filter((u) => u.role === "student").length < MIN_ANSWERS_TO_GRADE) {
    throw new Error("too_few_answers");
  }

  const transcript = rows
    .map((u) => `${u.role === "student" ? "Student" : "Teacher"}: ${u.text}`)
    .join("\n");

  const gradingPrompt = [
    "You are an experienced CEFR examiner. Grade the student's spoken level from this interview transcript.",
    "Transcript:",
    transcript,
    "",
    'Return ONLY JSON: {"level": "A1"|"A2"|"B1"|"B2", "skillNotesUk": "2-3 речення українською про сильні і слабкі сторони"}.',
    "skillNotesUk MUST begin with «Неофіційна оцінка:» — this is a practice estimate, not an official result.",
  ].join("\n");

  let graded: { level: DiagLevel; skillNotesUk: string } | null = null;
  for (let attempt = 0; attempt < 2 && !graded; attempt++) {
    try {
      const res = await chat({
        tier: "smart",
        json: true,
        messages: [{ role: "user", content: gradingPrompt }],
      });
      await recordChatUsage("smart", res.tokensIn, res.tokensOut);
      const data = JSON.parse(res.text) as { level?: string; skillNotesUk?: string };
      if (
        data.level &&
        ["A1", "A2", "B1", "B2"].includes(data.level) &&
        typeof data.skillNotesUk === "string"
      ) {
        graded = { level: data.level as DiagLevel, skillNotesUk: data.skillNotesUk };
      }
    } catch {
      // retry once
    }
  }
  if (!graded) throw new UpstreamError("grading failed");

  await db.insert(learnerProfile).values({
    level: graded.level,
    skillLevels: { notesUk: graded.skillNotesUk },
  });
  const startUnit = LEVEL_START_UNIT[graded.level];
  await db.insert(studyPlans).values({ planJson: { startUnitId: startUnit }, active: true });
  await setSetting("currentUnitId", startUnit);
  await db
    .update(lessons)
    .set({ status: "finished", finishedAt: new Date() })
    .where(eq(lessons.id, lesson.id));

  return graded;
}

/**
 * Wipes the placement so the level check can be redone (admin action):
 * removes the learner profile, diagnostic lessons with their utterances,
 * deactivates study plans and clears the current unit.
 */
export async function resetDiagnostics(): Promise<void> {
  const db = await getDb();
  const diagLessons = await db
    .select({ id: lessons.id })
    .from(lessons)
    .where(eq(lessons.unitId, DIAGNOSTIC_UNIT));
  for (const l of diagLessons) {
    await db.delete(utterances).where(eq(utterances.lessonId, l.id));
  }
  await db.delete(lessons).where(eq(lessons.unitId, DIAGNOSTIC_UNIT));
  await db.delete(learnerProfile);
  await db.delete(studyPlans);
  await db.delete(settingsTable).where(eq(settingsTable.key, "currentUnitId"));
}
