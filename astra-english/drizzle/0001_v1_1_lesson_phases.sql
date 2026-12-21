CREATE TABLE "unit_progress" (
	"unit_id" text PRIMARY KEY NOT NULL,
	"passed" boolean DEFAULT false NOT NULL,
	"best_score" real,
	"passed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "phase" text DEFAULT 'conversation' NOT NULL;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "constructor_results" jsonb;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "constructor_score" real;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "writing_results" jsonb;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "writing_score" real;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "passed" boolean;