import { z } from "zod";
import fs from "node:fs";
import path from "node:path";

/**
 * Listening Academy content schema (Q12 of "Черга автоматизації" in the
 * "План v2-v3" project doc).
 *
 * This is a separate, parallel track from the speaking curriculum in
 * `curriculum.ts` — a listening unit is never returned by `nextUnit()` there,
 * and nothing in this file touches the conversational units.json schema.
 * Listening units get their own id namespace (`l[abc][12]-\d\d`, e.g.
 * `la2-01`) so the two tracks can never collide.
 */

export const ListeningSpeakerSchema = z.object({
  /** Short id referenced by `ListeningLineSchema.speakerId`, e.g. "barista". */
  id: z.string().min(1),
  /** How the speaker's role/name is shown to the student, in Ukrainian. */
  nameUk: z.string().min(1),
  /**
   * Optional hint for picking a TTS voice when audio is generated (Q17).
   * Left optional for now: Q12 only needs the script text, not real audio.
   */
  voice: z.string().min(1).optional(),
});

export const ListeningLineSchema = z.object({
  /** Must match one of the script's `speakers[].id`. */
  speakerId: z.string().min(1),
  en: z.string().min(1),
});

export const ListeningScriptSchema = z
  .object({
    kind: z.enum(["dialogue", "monologue"]),
    speakers: z.array(ListeningSpeakerSchema).min(1),
    lines: z.array(ListeningLineSchema).min(1),
  })
  .superRefine((script, ctx) => {
    const known = new Set(script.speakers.map((s) => s.id));
    script.lines.forEach((line, i) => {
      if (!known.has(line.speakerId)) {
        ctx.addIssue({
          code: "custom",
          message: `line ${i} references unknown speakerId "${line.speakerId}"`,
        });
      }
    });
    if (script.kind === "monologue" && script.speakers.length !== 1) {
      ctx.addIssue({ code: "custom", message: "a monologue script must have exactly one speaker" });
    }
  });

export const MultipleChoiceExerciseSchema = z.object({
  type: z.literal("multiple-choice"),
  questionUk: z.string().min(1),
  options: z.array(z.string().min(1)).min(2),
  correctIndex: z.number().int().min(0),
  explanationUk: z.string().min(1),
});

export const GapFillingGapSchema = z.object({
  /** Any of these is accepted as correct, same spirit as sentenceConstructor's acceptableVariants. */
  answers: z.array(z.string().min(1)).min(1),
  hintUk: z.string(),
});

export const GapFillingExerciseSchema = z.object({
  type: z.literal("gap-filling"),
  /** Gaps are written as `___` in reading order, one per entry in `gaps`. */
  textWithGaps: z.string().min(1),
  gaps: z.array(GapFillingGapSchema).min(1),
});

export const DictationExerciseSchema = z.object({
  type: z.literal("dictation"),
  en: z.string().min(1),
});

export const TrueFalseExerciseSchema = z.object({
  type: z.literal("true-false"),
  statementUk: z.string().min(1),
  answer: z.boolean(),
  explanationUk: z.string().min(1),
});

export const RetellingExerciseSchema = z.object({
  type: z.literal("retelling"),
  promptUk: z.string().min(1),
  /** No auto-grading (Q16 decides the UI); these are what a correct retelling should mention. */
  keyPointsUk: z.array(z.string().min(1)).min(1),
});

export const ListeningExerciseSchema = z.discriminatedUnion("type", [
  MultipleChoiceExerciseSchema,
  GapFillingExerciseSchema,
  DictationExerciseSchema,
  TrueFalseExerciseSchema,
  RetellingExerciseSchema,
]);

export const ListeningUnitSchema = z
  .object({
    id: z.string().regex(/^l[abc][12]-\d{2}$/),
    level: z.enum(["A2", "B1", "B2", "C1"]),
    title: z.string().min(1),
    titleUk: z.string().min(1),
    topic: z.string().min(1),
    audioScript: ListeningScriptSchema,
    exercises: z.array(ListeningExerciseSchema).min(1),
    status: z.enum(["full", "skeleton"]),
  })
  .superRefine((u, ctx) => {
    if (u.status === "full" && u.audioScript.lines.length < 1) {
      ctx.addIssue({ code: "custom", message: `full listening unit ${u.id} needs at least one line` });
    }
  });

export type ListeningSpeaker = z.infer<typeof ListeningSpeakerSchema>;
export type ListeningLine = z.infer<typeof ListeningLineSchema>;
export type ListeningScript = z.infer<typeof ListeningScriptSchema>;
export type MultipleChoiceExercise = z.infer<typeof MultipleChoiceExerciseSchema>;
export type GapFillingExercise = z.infer<typeof GapFillingExerciseSchema>;
export type DictationExercise = z.infer<typeof DictationExerciseSchema>;
export type TrueFalseExercise = z.infer<typeof TrueFalseExerciseSchema>;
export type RetellingExercise = z.infer<typeof RetellingExerciseSchema>;
export type ListeningExercise = z.infer<typeof ListeningExerciseSchema>;
export type ListeningUnit = z.infer<typeof ListeningUnitSchema>;

const LEVEL_ORDER: Record<ListeningUnit["level"], number> = { A2: 0, B1: 1, B2: 2, C1: 3 };

let cache: ListeningUnit[] | null = null;

export function getListeningUnits(): ListeningUnit[] {
  if (cache) return cache;
  const dir = path.join(process.cwd(), "src", "content", "listening");
  const combined = path.join(dir, "listening-units.json");
  const raw: unknown[] = fs.existsSync(combined)
    ? (JSON.parse(fs.readFileSync(combined, "utf8")) as unknown[])
    : [];
  const units = raw.map((u) => ListeningUnitSchema.parse(u));
  units.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.id.localeCompare(b.id));
  cache = units;
  return units;
}

export function getListeningUnit(id: string): ListeningUnit {
  const unit = getListeningUnits().find((u) => u.id === id);
  if (!unit) throw new Error(`Unknown listening unit: ${id}`);
  return unit;
}
