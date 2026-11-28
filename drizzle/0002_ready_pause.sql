ALTER TABLE "games" ADD COLUMN "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "ready_for" text;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "ready_token" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "ready_token" text;