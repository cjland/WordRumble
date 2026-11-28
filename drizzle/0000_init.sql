CREATE TYPE "public"."game_phase" AS ENUM('LOBBY', 'RACING', 'FINISHED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."hurdle_status" AS ENUM('ACTIVE', 'SOLVED', 'MISSED');--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"phase" "game_phase" DEFAULT 'LOBBY' NOT NULL,
	"settings" jsonb NOT NULL,
	"words" text[] NOT NULL,
	"race_starts_at" timestamp with time zone,
	"next_code" text,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "games_title_len" CHECK (char_length("games"."title") between 1 and 60),
	CONSTRAINT "games_words_len" CHECK (cardinality("games"."words") = 5)
);
--> statement-breakpoint
CREATE TABLE "guesses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"hurdle_id" uuid NOT NULL,
	"row" integer NOT NULL,
	"word" text NOT NULL,
	"pattern" text NOT NULL,
	"prefilled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guesses_row_range" CHECK ("guesses"."row" between 0 and 5),
	CONSTRAINT "guesses_word_fmt" CHECK ("guesses"."word" ~ '^[a-z]{5}$')
);
--> statement-breakpoint
CREATE TABLE "host_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hurdles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"idx" integer NOT NULL,
	"status" "hurdle_status" DEFAULT 'ACTIVE' NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "hurdles_idx_range" CHECK ("hurdles"."idx" between 0 and 4)
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"display_name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"token_hash" text NOT NULL,
	"piece" text NOT NULL,
	"ready_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"racing" boolean DEFAULT false NOT NULL,
	"is_bot" boolean DEFAULT false NOT NULL,
	"finished_at" timestamp with time zone,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_name_len" CHECK (char_length("players"."display_name") between 1 and 20)
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL,
	"count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guesses" ADD CONSTRAINT "guesses_hurdle_id_hurdles_id_fk" FOREIGN KEY ("hurdle_id") REFERENCES "public"."hurdles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hurdles" ADD CONSTRAINT "hurdles_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hurdles" ADD CONSTRAINT "hurdles_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "games_code_uq" ON "games" USING btree ("code");--> statement-breakpoint
CREATE INDEX "games_expires_idx" ON "games" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "guesses_hurdle_row_uq" ON "guesses" USING btree ("hurdle_id","row");--> statement-breakpoint
CREATE UNIQUE INDEX "host_sessions_token_uq" ON "host_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "hurdles_player_idx_uq" ON "hurdles" USING btree ("player_id","idx");--> statement-breakpoint
CREATE INDEX "hurdles_game_idx" ON "hurdles" USING btree ("game_id");--> statement-breakpoint
CREATE UNIQUE INDEX "players_game_name_uq" ON "players" USING btree ("game_id","normalized_name");--> statement-breakpoint
CREATE UNIQUE INDEX "players_token_uq" ON "players" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "players_game_idx" ON "players" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "rate_limits_window_idx" ON "rate_limits" USING btree ("window_start");