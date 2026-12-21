import type { Unit } from "@/lib/curriculum";
import { reportPrompt, teacherSystemPrompt, type Mode } from "@/lib/prompts";
import type { DictationItem, SentenceConstructorItem, WritingPrompt } from "@/lib/curriculum";

export type { Mode };
export { MODE_LABELS_UK } from "@/lib/prompts";

export type LessonReport = {
  summaryUk: string;
  mistakes: {
    original: string;
    corrected: string;
    explanationUk: string;
    category: string;
  }[];
  newWords: string[];
  criteriaMet: number;
  nextFocusUk: string;
};

export type DailyPlan = {
  items: {
    kind: "vocab_review" | "conversation" | "mistake_review";
    minutes: number;
    unitId?: string;
  }[];
};

export function buildSystemPrompt(
  unit: Unit,
  mode: Mode,
  profile: { level: string; recentMistakes: string[] },
): string {
  return teacherSystemPrompt(unit, mode, profile);
}

export function buildDailyPlan(input: {
  dueCards: number;
  unit: Unit;
  recentMistakeCategories: string[];
}): DailyPlan {
  const items: DailyPlan["items"] = [];
  if (input.dueCards > 0) {
    items.push({ kind: "vocab_review", minutes: Math.min(10, 2 + input.dueCards) });
  }
  items.push({ kind: "conversation", minutes: 20, unitId: input.unit.id });
  if (input.recentMistakeCategories.length > 0) {
    items.push({ kind: "mistake_review", minutes: 5 });
  }
  return { items };
}

export function isUnitPassed(report: LessonReport, unit: Unit): boolean {
  const total = unit.successCriteria.length;
  // A skeleton unit (no written content yet) can never be "passed": otherwise the
  // student would be auto-advanced through empty units with a climbing progress bar.
  if (unit.status !== "full" || total === 0) return false;
  return report.criteriaMet >= 0.7 * total;
}

/* ---------- v1.1: Sentence Constructor (uk -> en) + Dictation + Writing ---------- */

/** Lowercase, unify quotes, strip terminal punctuation, collapse whitespace. */
export function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[.,!?;:"“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True if the student's answer matches any acceptable variant, ignoring case/punctuation. */
export function checkAgainstVariants(studentAnswer: string, variants: string[]): boolean {
  const norm = normalizeAnswer(studentAnswer);
  if (!norm) return false;
  return variants.some((v) => normalizeAnswer(v) === norm);
}

export function checkConstructorAnswer(
  item: SentenceConstructorItem,
  studentAnswer: string,
): boolean {
  return checkAgainstVariants(studentAnswer, item.acceptableVariants);
}

export function checkDictationAnswer(item: DictationItem, studentAnswer: string): boolean {
  return checkAgainstVariants(studentAnswer, [item.en]);
}

/** Fraction of results marked correct; 0 for an empty list (nothing answered yet). */
export function scoreFraction(results: { correct: boolean }[]): number {
  if (results.length === 0) return 0;
  return results.filter((r) => r.correct).length / results.length;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function meetsMinWords(text: string, prompt: Pick<WritingPrompt, "minWords">): boolean {
  return countWords(text) >= prompt.minWords;
}

/**
 * Writing-block score: 60% dictation accuracy + 40% whether the student's own
 * sentence(s) reached the prompt's minimum word count.
 */
export function scoreWritingBlock(input: {
  dictationResults: { correct: boolean }[];
  ownSentenceText: string;
  prompt: Pick<WritingPrompt, "minWords">;
}): number {
  const dictationAccuracy = scoreFraction(input.dictationResults);
  const wordsOk = meetsMinWords(input.ownSentenceText, input.prompt);
  return 0.6 * dictationAccuracy + 0.4 * (wordsOk ? 1 : 0);
}

const CONVERSATION_WEIGHT = 0.4;
const CONSTRUCTOR_WEIGHT = 0.3;
const WRITING_WEIGHT = 0.3;
const LESSON_PASS_THRESHOLD = 0.7;

/**
 * Combined pass/fail across all three v1.1 blocks. Mirrors isUnitPassed's guard:
 * a skeleton unit (or a unit with no successCriteria) can never be passed.
 */
export function isLessonPassed(input: {
  unit: Unit;
  conversationCriteriaMet: number;
  constructorScore: number;
  writingScore: number;
}): boolean {
  const total = input.unit.successCriteria.length;
  if (input.unit.status !== "full" || total === 0) return false;
  const conversationScore = Math.max(0, Math.min(1, input.conversationCriteriaMet / total));
  const overall =
    CONVERSATION_WEIGHT * conversationScore +
    CONSTRUCTOR_WEIGHT * input.constructorScore +
    WRITING_WEIGHT * input.writingScore;
  return overall >= LESSON_PASS_THRESHOLD;
}

export function buildReportPrompt(
  transcript: { role: "student" | "teacher"; text: string }[],
  unit: Unit,
): string {
  return reportPrompt(transcript, unit);
}

/** Parse the smart model's JSON reply into a LessonReport, throwing on bad shape. */
export function parseLessonReport(raw: string): LessonReport {
  const data = JSON.parse(raw) as Partial<LessonReport>;
  if (
    typeof data.summaryUk !== "string" ||
    !Array.isArray(data.mistakes) ||
    !Array.isArray(data.newWords) ||
    typeof data.criteriaMet !== "number" ||
    typeof data.nextFocusUk !== "string"
  ) {
    throw new Error("Bad lesson report shape");
  }
  return {
    summaryUk: data.summaryUk,
    mistakes: data.mistakes.filter(
      (m): m is LessonReport["mistakes"][number] =>
        !!m && typeof m.original === "string" && typeof m.corrected === "string",
    ).map((m) => ({
      original: m.original,
      corrected: m.corrected,
      explanationUk: m.explanationUk ?? "",
      category: m.category ?? "Інше",
    })),
    newWords: data.newWords.filter((w): w is string => typeof w === "string"),
    criteriaMet: data.criteriaMet,
    nextFocusUk: data.nextFocusUk,
  };
}
