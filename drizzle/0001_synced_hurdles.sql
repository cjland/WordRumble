ALTER TABLE "games" ADD COLUMN "current_hurdle" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "hurdle_opens_at" timestamp with time zone;