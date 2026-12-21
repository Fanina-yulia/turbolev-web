import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const learnerProfile = pgTable("learner_profile", {
  id: serial("id").primaryKey(),
  level: text("level").notNull(),
  skillLevels: jsonb("skill_levels"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const lessons = pgTable("lessons", {
  id: serial("id").primaryKey(),
  date: text("date").notNull(), // YYYY-MM-DD, Europe/Kyiv
  unitId: text("unit_id").notNull(),
  mode: text("mode").notNull(),
  status: text("status").notNull(), // 'active' | 'finished'
  // v1.1 three-block lesson: conversation -> constructor -> writing -> done.
  // 'status' stays 'active' until 'done', at which point it flips to 'finished'.
  phase: text("phase").notNull().default("conversation"),
  planJson: jsonb("plan_json").notNull(),
  reportJson: jsonb("report_json"),
  constructorResults: jsonb("constructor_results"),
  constructorScore: real("constructor_score"),
  writingResults: jsonb("writing_results"),
  writingScore: real("writing_score"),
  // Final combined pass/fail across all three blocks (null until phase === 'done').
  passed: boolean("passed"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const utterances = pgTable("utterances", {
  id: serial("id").primaryKey(),
  lessonId: integer("lesson_id")
    .notNull()
    .references(() => lessons.id),
  role: text("role").notNull(), // 'student' | 'teacher'
  text: text("text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mistakes = pgTable("mistakes", {
  id: serial("id").primaryKey(),
  lessonId: integer("lesson_id")
    .notNull()
    .references(() => lessons.id),
  original: text("original").notNull(),
  corrected: text("corrected").notNull(),
  explanationUk: text("explanation_uk").notNull(),
  category: text("category").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vocabulary = pgTable("vocabulary", {
  id: serial("id").primaryKey(),
  word: text("word").notNull().unique(),
  translationUk: text("translation_uk").notNull(),
  ipa: text("ipa"),
  exampleEn: text("example_en").notNull(),
  unitId: text("unit_id"),
  addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
});

export const flashcards = pgTable("flashcards", {
  id: serial("id").primaryKey(),
  vocabularyId: integer("vocabulary_id")
    .notNull()
    .unique()
    .references(() => vocabulary.id),
  fsrsState: jsonb("fsrs_state").notNull(),
  due: timestamp("due", { withTimezone: true }).notNull(),
});

export const reviewLog = pgTable("review_log", {
  id: serial("id").primaryKey(),
  flashcardId: integer("flashcard_id")
    .notNull()
    .references(() => flashcards.id),
  rating: integer("rating").notNull(), // 1..4
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const studyPlans = pgTable("study_plans", {
  id: serial("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  planJson: jsonb("plan_json").notNull(),
  active: boolean("active").notNull().default(true),
});

export const modelUsage = pgTable("model_usage", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  kind: text("kind").notNull(), // 'stt' | 'chat_fast' | 'chat_smart' | 'tts'
  units: real("units").notNull(),
  costUsd: real("cost_usd").notNull(),
});

// One row per curriculum unit, tracking the "План навчання" (study plan) page:
// passed units show a checkmark, the current unit is highlighted, the rest are locked.
export const unitProgress = pgTable("unit_progress", {
  unitId: text("unit_id").primaryKey(),
  passed: boolean("passed").notNull().default(false),
  bestScore: real("best_score"),
  passedAt: timestamp("passed_at", { withTimezone: true }),
});
