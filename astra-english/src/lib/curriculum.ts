import { z } from "zod";
import fs from "node:fs";
import path from "node:path";

export const SentenceConstructorItemSchema = z.object({
  uk: z.string().min(1),
  en: z.string().min(1),
  acceptableVariants: z.array(z.string().min(1)).min(1),
  hintUk: z.string(),
  commonMistakeUk: z.string(),
});

export const DictationItemSchema = z.object({
  en: z.string().min(1),
  difficulty: z.enum(["easy", "medium", "hard"]),
});

export const WritingPromptSchema = z.object({
  promptUk: z.string().min(1),
  promptEn: z.string().min(1),
  minWords: z.number().int().positive(),
  exampleAnswerEn: z.string().min(1),
});

export const UnitSchema = z
  .object({
    id: z.string().regex(/^[abc][12]-\d{2}$/),
    level: z.enum(["A2", "B1", "B2", "C1"]),
    title: z.string().min(1),
    titleUk: z.string().min(1),
    goal: z.string().min(1),
    grammarFocus: z.array(z.string()),
    vocabulary: z.array(
      z.object({
        word: z.string().min(1),
        translationUk: z.string().min(1),
        exampleEn: z.string().min(1),
      }),
    ),
    scenario: z.string(),
    successCriteria: z.array(z.string()),
    status: z.enum(["full", "skeleton"]),
    sentenceConstructor: z.array(SentenceConstructorItemSchema).optional(),
    dictation: z.array(DictationItemSchema).optional(),
    writingPrompt: WritingPromptSchema.optional(),
  })
  .superRefine((u, ctx) => {
    if (u.status === "full") {
      if (u.vocabulary.length < 8) {
        ctx.addIssue({ code: "custom", message: `full unit ${u.id} needs ≥8 vocabulary items` });
      }
      if (u.scenario.trim().length === 0) {
        ctx.addIssue({ code: "custom", message: `full unit ${u.id} needs a scenario` });
      }
    }
  });

export type Unit = z.infer<typeof UnitSchema>;
export type SentenceConstructorItem = z.infer<typeof SentenceConstructorItemSchema>;
export type DictationItem = z.infer<typeof DictationItemSchema>;
export type WritingPrompt = z.infer<typeof WritingPromptSchema>;

const LEVEL_ORDER: Record<Unit["level"], number> = { A2: 0, B1: 1, B2: 2, C1: 3 };

let cache: Unit[] | null = null;

export function getUnits(): Unit[] {
  if (cache) return cache;
  const dir = path.join(process.cwd(), "src", "content", "units");
  const combined = path.join(dir, "units.json");
  const raw: unknown[] = fs.existsSync(combined)
    ? (JSON.parse(fs.readFileSync(combined, "utf8")) as unknown[])
    : fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const units = raw.map((u) => UnitSchema.parse(u));
  units.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.id.localeCompare(b.id));
  cache = units;
  return units;
}

export function getUnit(id: string): Unit {
  const unit = getUnits().find((u) => u.id === id);
  if (!unit) throw new Error(`Unknown unit: ${id}`);
  return unit;
}

/** The unit after `afterId` in level order; the first unit when afterId is null. */
export function nextUnit(afterId: string | null): Unit | null {
  const units = getUnits();
  if (afterId === null) return units[0] ?? null;
  const idx = units.findIndex((u) => u.id === afterId);
  if (idx === -1) throw new Error(`Unknown unit: ${afterId}`);
  return units[idx + 1] ?? null;
}
