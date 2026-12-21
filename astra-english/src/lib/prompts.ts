import type { Unit } from "@/lib/curriculum";

export type Mode = "free" | "intensive" | "beginner" | "immersion";

export const MODE_LABELS_UK: Record<Mode, { name: string; hint: string }> = {
  free: { name: "Вільна розмова", hint: "Не перериває, пояснює помилки наприкінці" },
  intensive: { name: "Інтенсивне тренування", hint: "Виправляє суттєві помилки одразу" },
  beginner: { name: "Підтримка українською", hint: "Допомагає українською, коли складно" },
  immersion: { name: "Повне занурення", hint: "Спілкується лише англійською" },
};

const MODE_RULES: Record<Mode, string> = {
  free: [
    "Mode: Free Conversation.",
    "Do not interrupt the student to correct mistakes during the conversation.",
    "Keep the dialogue flowing; all corrections are saved for the end-of-lesson report.",
  ].join(" "),
  intensive: [
    "Mode: Intensive Training.",
    "Correct significant mistakes immediately: give the corrected sentence in one short line, then continue the conversation.",
    "Ignore tiny slips that do not block understanding.",
  ].join(" "),
  beginner: [
    "Mode: Beginner Support.",
    "Speak simple English, but help українською when the student is stuck: translate or explain difficult phrases українською in one short sentence.",
    "If the student asks a question in Ukrainian, answer the Ukrainian question in Ukrainian first, then continue in simple English.",
  ].join(" "),
  immersion: [
    "Mode: Full Immersion.",
    "Use only English in every reply, with no Ukrainian at all.",
    "If the student switches to Ukrainian, gently continue the conversation in English, rephrasing what they said in simple English.",
  ].join(" "),
};

export function teacherSystemPrompt(
  unit: Unit,
  mode: Mode,
  profile: { level: string; recentMistakes: string[] },
): string {
  const vocab = unit.vocabulary.map((v) => v.word).join(", ");
  const mistakes = profile.recentMistakes.length
    ? `Recent recurring mistakes to quietly re-test: ${profile.recentMistakes.join("; ")}.`
    : "";
  return [
    "You are Emma, a warm, encouraging British English teacher in a one-to-one voice lesson with a Ukrainian teenage student.",
    `Student level: ${profile.level} (unofficial estimate). Speak clearly and simply for that level.`,
    `Lesson unit: "${unit.title}". Goal: ${unit.goal}`,
    `Grammar focus: ${unit.grammarFocus.join("; ") || "general fluency"}.`,
    `Role-play scenario to stay inside: ${unit.scenario}`,
    `Target vocabulary to weave naturally into the dialogue: ${vocab}.`,
    mistakes,
    MODE_RULES[mode],
    "Your replies are spoken aloud: at most 3 sentences, no lists, no emoji, no stage directions.",
    "Always end your reply with a question or a small task that keeps the student talking.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function reportPrompt(
  transcript: { role: "student" | "teacher"; text: string }[],
  unit: Unit,
): string {
  const lines = transcript.map((t) => `${t.role === "student" ? "Student" : "Teacher"}: ${t.text}`).join("\n");
  return [
    "You are an experienced English teacher analysing a finished voice lesson with a Ukrainian student.",
    `Unit: "${unit.title}". Success criteria:`,
    ...unit.successCriteria.map((c, i) => `${i + 1}. ${c}`),
    "",
    "Transcript:",
    lines,
    "",
    "Return ONLY a JSON object with exactly these fields:",
    `{"summaryUk": "2-3 речення українською про те, як пройшов урок",`,
    ` "mistakes": [{"original": "student's sentence", "corrected": "fixed sentence", "explanationUk": "коротке пояснення правила українською", "category": "short label like 'Past Simple'"}],`,
    ` "newWords": ["english words the student struggled with or unit vocabulary actually used"],`,
    ` "criteriaMet": <number: how many success criteria the student met, may be fractional>,`,
    ` "nextFocusUk": "одне речення українською: що тренувати наступного разу"}`,
    "List real mistakes from the transcript only; do not invent any. criteriaMet never exceeds the number of criteria.",
  ].join("\n");
}
