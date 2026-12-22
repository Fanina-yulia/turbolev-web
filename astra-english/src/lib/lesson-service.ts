import { and, asc, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { learnerProfile, lessons, mistakes, unitProgress, utterances } from "@/db/schema";
import { getConfig, getSetting, setSetting } from "@/lib/config";
import { getUnit, nextUnit, type DictationItem, type SentenceConstructorItem, type Unit } from "@/lib/curriculum";
import {
  buildDailyPlan,
  buildReportPrompt,
  buildSystemPrompt,
  checkConstructorAnswer,
  checkDictationAnswer,
  isLessonPassed,
  isUnitPassed,
  parseLessonReport,
  scoreFraction,
  scoreWritingBlock,
  type DailyPlan,
  type LessonReport,
  type Mode,
} from "@/lib/lesson";
import { chat, synthesize, transcribe, type ChatMessage } from "@/lib/openai";
import {
  chatCost,
  checkBudget,
  costOf,
  kyivDate,
  recordUsage,
  type BudgetStatus,
} from "@/lib/usage";
import { addWordsFromReport, getDueCount } from "@/lib/vocab";
// Re-exported so existing imports (`from "@/lib/lesson-service"`) keep working; the
// canonical definition lives in "@/lib/errors" so lib/vocab.ts can use it too without
// a circular import back into this module.
import { UpstreamError } from "@/lib/errors";

export { UpstreamError };

export async function getCurrentUnit(): Promise<Unit> {
  const id = (await getSetting<string>("currentUnitId")) ?? "a2-01";
  try {
    return getUnit(id);
  } catch {
    return getUnit("a2-01");
  }
}

async function getProfile(): Promise<{ level: string; recentMistakes: string[] }> {
  const db = await getDb();
  const profiles = await db.select().from(learnerProfile).orderBy(desc(learnerProfile.id)).limit(1);
  const recent = await db
    .select()
    .from(mistakes)
    .orderBy(desc(mistakes.id))
    .limit(5);
  return {
    level: profiles[0]?.level ?? "A2",
    recentMistakes: recent.map((m) => `${m.original} → ${m.corrected} (${m.category})`),
  };
}

async function recordChat(tier: "fast" | "smart", tokensIn: number, tokensOut: number) {
  const cfg = await getConfig();
  await recordUsage(
    tier === "fast" ? "chat_fast" : "chat_smart",
    tokensIn + tokensOut,
    chatCost(tier, tokensIn, tokensOut, cfg),
  );
}

async function recordStt(seconds: number) {
  const cfg = await getConfig();
  const minutes = seconds / 60;
  await recordUsage("stt", minutes, costOf("stt", minutes, cfg));
}

async function recordTts(chars: number) {
  const cfg = await getConfig();
  await recordUsage("tts", chars, costOf("tts", chars, cfg));
}

export type StartResult =
  | { blocked: BudgetStatus }
  | {
      blocked: null;
      lessonId: number;
      planJson: DailyPlan;
      resumed: boolean;
      greetingText: string;
      greetingAudioB64: string | null;
      history: { role: string; text: string }[];
      mode: Mode;
      unitTitle: string;
    };

export async function startLesson(mode: Mode, now = new Date()): Promise<StartResult> {
  const db = await getDb();
  const today = kyivDate(now);

  const existing = await db
    .select()
    .from(lessons)
    .where(
      and(eq(lessons.date, today), eq(lessons.status, "active"), ne(lessons.mode, "diagnostic")),
    )
    .limit(1);
  if (existing.length) {
    const lesson = existing[0];
    const history = await db
      .select()
      .from(utterances)
      .where(eq(utterances.lessonId, lesson.id))
      .orderBy(asc(utterances.id));
    const lastTeacher = [...history].reverse().find((u) => u.role === "teacher");
    return {
      blocked: null,
      lessonId: lesson.id,
      planJson: lesson.planJson as DailyPlan,
      resumed: true,
      greetingText: lastTeacher?.text ?? "",
      greetingAudioB64: null,
      history: history.map((u) => ({ role: u.role, text: u.text })),
      mode: lesson.mode as Mode,
      unitTitle: getUnit(lesson.unitId).title,
    };
  }

  const budget = await checkBudget(now);
  if (budget !== "ok") return { blocked: budget };

  const unit = await getCurrentUnit();
  const profile = await getProfile();
  const db2 = await getDb();
  const recentCats = (
    await db2.select().from(mistakes).orderBy(desc(mistakes.id)).limit(10)
  ).map((m) => m.category);
  const plan = buildDailyPlan({
    dueCards: await getDueCount(now),
    unit,
    recentMistakeCategories: [...new Set(recentCats)],
  });

  let greeting: { text: string; tokensIn: number; tokensOut: number };
  let audio: { audio: Buffer; chars: number };
  try {
    greeting = await chat({
      tier: "fast",
      messages: [
        { role: "system", content: buildSystemPrompt(unit, mode, profile) },
        {
          role: "user",
          content:
            "Start the lesson: greet the student warmly by saying hello, name today's topic in one short sentence, and ask the first easy question of the scenario.",
        },
      ],
    });
    const cfg = await getConfig();
    audio = await synthesize(greeting.text, { voice: cfg.voice.name, speed: cfg.voice.speed });
  } catch {
    throw new UpstreamError("greeting failed");
  }
  await recordChat("fast", greeting.tokensIn, greeting.tokensOut);
  await recordTts(audio.chars);

  const [lesson] = await db
    .insert(lessons)
    .values({
      date: today,
      unitId: unit.id,
      mode,
      status: "active",
      planJson: plan,
    })
    .returning();
  await db.insert(utterances).values({
    lessonId: lesson.id,
    role: "teacher",
    text: greeting.text,
  });

  return {
    blocked: null,
    lessonId: lesson.id,
    planJson: plan,
    resumed: false,
    greetingText: greeting.text,
    greetingAudioB64: audio.audio.toString("base64"),
    history: [{ role: "teacher", text: greeting.text }],
    mode,
    unitTitle: unit.title,
  };
}

export type TurnResult =
  | { kind: "empty"; promptUk: string }
  | {
      kind: "ok";
      studentText: string;
      teacherText: string;
      audioB64: string;
      wrapUp: boolean;
    };

export async function lessonTurn(
  lessonId: number,
  audio: Buffer,
  mime: string,
  now = new Date(),
): Promise<TurnResult> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson || lesson.status !== "active") throw new Error("lesson_not_found");

  let stt: { text: string; seconds: number };
  try {
    stt = await transcribe(audio, mime);
  } catch {
    throw new UpstreamError("stt failed");
  }
  await recordStt(stt.seconds);

  const studentText = stt.text.trim();
  if (studentText.length < 2) {
    return {
      kind: "empty",
      promptUk: "Я тебе не почула. Спробуй сказати ще раз, трохи ближче до мікрофона.",
    };
  }

  const unit = getUnit(lesson.unitId);
  const profile = await getProfile();
  const history = await db
    .select()
    .from(utterances)
    .where(eq(utterances.lessonId, lessonId))
    .orderBy(asc(utterances.id));

  const wrapUp = (await checkBudget(now)) !== "ok";
  const system =
    buildSystemPrompt(unit, lesson.mode as Mode, profile) +
    (wrapUp
      ? "\nThe lesson time is over: briefly sum up what the student did well in 2 sentences and say goodbye warmly. Do not ask another question."
      : "");

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...history.map((u) => ({
      role: (u.role === "student" ? "user" : "assistant") as "user" | "assistant",
      content: u.text,
    })),
    { role: "user", content: studentText },
  ];

  let reply: { text: string; tokensIn: number; tokensOut: number };
  let speech: { audio: Buffer; chars: number };
  try {
    reply = await chat({ tier: "fast", messages });
    const cfg = await getConfig();
    speech = await synthesize(reply.text, { voice: cfg.voice.name, speed: cfg.voice.speed });
  } catch {
    throw new UpstreamError("chat/tts failed");
  }
  await recordChat("fast", reply.tokensIn, reply.tokensOut);
  await recordTts(speech.chars);

  await db.insert(utterances).values([
    { lessonId, role: "student", text: studentText },
    { lessonId, role: "teacher", text: reply.text },
  ]);

  return {
    kind: "ok",
    studentText,
    teacherText: reply.text,
    audioB64: speech.audio.toString("base64"),
    wrapUp,
  };
}

export type ConstructorPromptItem = { index: number; uk: string; hintUk: string };
export type DictationPromptItem = { index: number; difficulty: DictationItem["difficulty"] };

export type FinishConversationResult = {
  report: LessonReport;
  nextPhase: "constructor" | "done";
  constructorItems?: ConstructorPromptItem[];
};

/**
 * Ends the conversation block: grades the transcript via the smart model, stores
 * the report/mistakes/vocab (same side effects as before v1.1). If the unit has
 * Sentence Constructor content, moves the lesson into the constructor phase and
 * returns its (answer-free) items; otherwise falls back to the old single-phase
 * behaviour (grade conversation alone, maybe advance the unit, done).
 */
export async function finishLesson(lessonId: number): Promise<FinishConversationResult> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("lesson_not_found");
  const unit = getUnit(lesson.unitId);

  if (lesson.phase !== "conversation") {
    // Already graded (idempotent retry): report back where the lesson currently stands.
    const report = lesson.reportJson as LessonReport;
    if (lesson.phase === "done" || !unit.sentenceConstructor?.length) {
      return { report, nextPhase: "done" };
    }
    return {
      report,
      nextPhase: "constructor",
      constructorItems: unit.sentenceConstructor.map((item, index) => ({
        index,
        uk: item.uk,
        hintUk: item.hintUk,
      })),
    };
  }

  const transcript = (
    await db
      .select()
      .from(utterances)
      .where(eq(utterances.lessonId, lessonId))
      .orderBy(asc(utterances.id))
  ).map((u) => ({ role: u.role as "student" | "teacher", text: u.text }));

  let report: LessonReport | null = null;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2 && !report; attempt++) {
    try {
      const res = await chat({
        tier: "smart",
        json: true,
        messages: [{ role: "user", content: buildReportPrompt(transcript, unit) }],
      });
      await recordChat("smart", res.tokensIn, res.tokensOut);
      report = parseLessonReport(res.text);
    } catch (err) {
      lastErr = err;
    }
  }
  if (!report) throw new UpstreamError(`report failed: ${String(lastErr)}`);

  const hasConstructor = unit.status === "full" && (unit.sentenceConstructor?.length ?? 0) > 0;
  const nextPhase: "constructor" | "done" = hasConstructor ? "constructor" : "done";

  await db
    .update(lessons)
    .set({
      reportJson: report,
      phase: nextPhase,
      status: nextPhase === "done" ? "finished" : "active",
      finishedAt: nextPhase === "done" ? new Date() : null,
    })
    .where(eq(lessons.id, lessonId));

  if (report.mistakes.length) {
    await db.insert(mistakes).values(
      report.mistakes.map((m) => ({
        lessonId,
        original: m.original,
        corrected: m.corrected,
        explanationUk: m.explanationUk,
        category: m.category,
      })),
    );
  }

  await addWordsFromReport(report.newWords, lesson.unitId);

  if (nextPhase === "done") {
    // No v1.1 content on this unit (e.g. a skeleton, if one is ever reintroduced):
    // fall back to the original conversation-only pass/advance behaviour.
    // All A2/B1/B2/C1 units are "full" as of Q1-Q9, so this path is dormant today.
    if (isUnitPassed(report, unit)) {
      const next = nextUnit(unit.id);
      if (next && next.status === "full") await setSetting("currentUnitId", next.id);
    }
    await upsertUnitProgressIfPassed(unit, isUnitPassed(report, unit), 1);
    return { report, nextPhase: "done" };
  }

  return {
    report,
    nextPhase: "constructor",
    constructorItems: unit.sentenceConstructor!.map((item, index) => ({
      index,
      uk: item.uk,
      hintUk: item.hintUk,
    })),
  };
}

type StoredConstructorResult = { index: number; correct: boolean; studentAnswer: string };
type StoredDictationResult = { index: number; correct: boolean; studentAnswer: string };

function itemAt<T>(items: T[] | undefined, index: number): T {
  const item = items?.[index];
  if (!item) throw new Error("bad_index");
  return item;
}

/** Checks one Sentence Constructor answer and persists the result for this lesson. */
export async function checkConstructorItem(
  lessonId: number,
  index: number,
  studentAnswer: string,
): Promise<{ correct: boolean; correctAnswer: string; explanationUk: string }> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("lesson_not_found");
  const unit = getUnit(lesson.unitId);
  const item: SentenceConstructorItem = itemAt(unit.sentenceConstructor, index);

  const correct = checkConstructorAnswer(item, studentAnswer);
  const prior = ((lesson.constructorResults as StoredConstructorResult[] | null) ?? []).filter(
    (r) => r.index !== index,
  );
  const updated = [...prior, { index, correct, studentAnswer }];
  await db.update(lessons).set({ constructorResults: updated }).where(eq(lessons.id, lessonId));

  return {
    correct,
    correctAnswer: item.en,
    explanationUk: correct ? "" : item.commonMistakeUk || item.hintUk,
  };
}

export type FinishConstructorResult = {
  constructorScore: number;
  dictationItems: DictationPromptItem[];
  writingPrompt: { promptUk: string; promptEn: string; minWords: number };
};

/** Scores the constructor phase and moves the lesson into the writing phase. */
export async function finishConstructorPhase(lessonId: number): Promise<FinishConstructorResult> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("lesson_not_found");
  const unit = getUnit(lesson.unitId);
  const total = unit.sentenceConstructor?.length ?? 0;
  const results = (lesson.constructorResults as StoredConstructorResult[] | null) ?? [];
  // Unanswered items count as incorrect, so skipping does not inflate the score.
  const padded = Array.from({ length: total }, (_, i) => {
    const found = results.find((r) => r.index === i);
    return { correct: found?.correct ?? false };
  });
  const constructorScore = scoreFraction(padded);

  await db
    .update(lessons)
    .set({ phase: "writing", constructorScore })
    .where(eq(lessons.id, lessonId));

  const wp = unit.writingPrompt!;
  return {
    constructorScore,
    dictationItems: (unit.dictation ?? []).map((d, index) => ({ index, difficulty: d.difficulty })),
    writingPrompt: { promptUk: wp.promptUk, promptEn: wp.promptEn, minWords: wp.minWords },
  };
}

/** Synthesizes the dictated sentence's audio (teacher's voice reads it aloud). */
export async function getDictationAudio(lessonId: number, index: number): Promise<string> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("lesson_not_found");
  const unit = getUnit(lesson.unitId);
  const item: DictationItem = itemAt(unit.dictation, index);
  const cfg = await getConfig();
  let speech: { audio: Buffer; chars: number };
  try {
    speech = await synthesize(item.en, { voice: cfg.voice.name, speed: cfg.voice.speed });
  } catch {
    throw new UpstreamError("tts failed");
  }
  await recordTts(speech.chars);
  return speech.audio.toString("base64");
}

/** Checks one dictation answer and persists the result for this lesson. */
export async function checkDictationItem(
  lessonId: number,
  index: number,
  studentAnswer: string,
): Promise<{ correct: boolean; correctAnswer: string }> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("lesson_not_found");
  const unit = getUnit(lesson.unitId);
  const item: DictationItem = itemAt(unit.dictation, index);

  const correct = checkDictationAnswer(item, studentAnswer);
  const writingResults = (lesson.writingResults as {
    dictationResults?: StoredDictationResult[];
  } | null) ?? {};
  const prior = (writingResults.dictationResults ?? []).filter((r) => r.index !== index);
  const updated = [...prior, { index, correct, studentAnswer }];
  await db
    .update(lessons)
    .set({ writingResults: { ...writingResults, dictationResults: updated } })
    .where(eq(lessons.id, lessonId));

  return { correct, correctAnswer: item.en };
}

export type CompletedLessonResult = {
  report: LessonReport;
  constructorScore: number;
  writingScore: number;
  passed: boolean;
};

async function upsertUnitProgressIfPassed(unit: Unit, passed: boolean, score: number) {
  if (!passed) return;
  const db = await getDb();
  await db
    .insert(unitProgress)
    .values({ unitId: unit.id, passed: true, bestScore: score, passedAt: new Date() })
    .onConflictDoUpdate({
      target: unitProgress.unitId,
      set: { passed: true, bestScore: score, passedAt: new Date() },
    });
}

/**
 * Submits the student's own writing, scores the writing block, combines all
 * three blocks' scores, and finalizes the lesson: marks it done, decides
 * pass/fail, records unit progress, and advances currentUnitId on a pass.
 */
export async function submitWriting(
  lessonId: number,
  ownSentence: string,
): Promise<CompletedLessonResult> {
  const db = await getDb();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("lesson_not_found");
  const unit = getUnit(lesson.unitId);
  const wp = unit.writingPrompt!;

  const writingResults = (lesson.writingResults as {
    dictationResults?: StoredDictationResult[];
  } | null) ?? {};
  const dictationTotal = unit.dictation?.length ?? 0;
  const paddedDictation = Array.from({ length: dictationTotal }, (_, i) => {
    const found = (writingResults.dictationResults ?? []).find((r) => r.index === i);
    return { correct: found?.correct ?? false };
  });
  const writingScore = scoreWritingBlock({
    dictationResults: paddedDictation,
    ownSentenceText: ownSentence,
    prompt: wp,
  });

  const report = lesson.reportJson as LessonReport;
  const constructorScore = lesson.constructorScore ?? 0;
  const passed = isLessonPassed({
    unit,
    conversationCriteriaMet: report.criteriaMet,
    constructorScore,
    writingScore,
  });

  await db
    .update(lessons)
    .set({
      writingResults: { ...writingResults, ownSentence, wordCount: ownSentence.trim().split(/\s+/).filter(Boolean).length },
      writingScore,
      phase: "done",
      status: "finished",
      passed,
      finishedAt: new Date(),
    })
    .where(eq(lessons.id, lessonId));

  const overall = 0.4 * (report.criteriaMet / Math.max(1, unit.successCriteria.length)) +
    0.3 * constructorScore +
    0.3 * writingScore;
  await upsertUnitProgressIfPassed(unit, passed, overall);

  if (passed) {
    const next = nextUnit(unit.id);
    if (next && next.status === "full") await setSetting("currentUnitId", next.id);
  }

  return { report, constructorScore, writingScore, passed };
}

export async function explainPhrase(text: string): Promise<string> {
  let res: { text: string; tokensIn: number; tokensOut: number };
  try {
    res = await chat({
      tier: "fast",
      messages: [
        {
          role: "user",
          content: `Поясни українською простими словами, що означає ця англійська фраза, одним-двома реченнями: "${text}"`,
        },
      ],
    });
  } catch {
    throw new UpstreamError("explain failed");
  }
  await recordChat("fast", res.tokensIn, res.tokensOut);
  return res.text;
}
