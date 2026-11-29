CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"name" text NOT NULL,
	"piece" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "race_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rivalry_id" uuid NOT NULL,
	"game_code" text NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	"scoring" text NOT NULL,
	"profile_id" uuid NOT NULL,
	"name" text NOT NULL,
	"piece" text NOT NULL,
	"place" integer NOT NULL,
	"score" integer NOT NULL,
	"total_ms" integer NOT NULL,
	"tries" integer NOT NULL,
	"solved" integer NOT NULL,
	"missed" integer NOT NULL,
	"best_hurdle_ms" integer
);
--> statement-breakpoint
CREATE TABLE "rivalries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"member_key" text NOT NULL,
	"name" text NOT NULL,
	"settings" jsonb NOT NULL,
	"used_words" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_played_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rivalry_members" (
	"rivalry_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "rivalry_id" uuid;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "captain_player_id" uuid;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "profile_id" uuid;--> statement-breakpoint
ALTER TABLE "race_results" ADD CONSTRAINT "race_results_rivalry_id_rivalries_id_fk" FOREIGN KEY ("rivalry_id") REFERENCES "public"."rivalries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "race_results" ADD CONSTRAINT "race_results_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rivalry_members" ADD CONSTRAINT "rivalry_members_rivalry_id_rivalries_id_fk" FOREIGN KEY ("rivalry_id") REFERENCES "public"."rivalries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rivalry_members" ADD CONSTRAINT "rivalry_members_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profiles_token_uq" ON "profiles" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "race_results_game_profile_uq" ON "race_results" USING btree ("game_code","profile_id");--> statement-breakpoint
CREATE INDEX "race_results_rivalry_idx" ON "race_results" USING btree ("rivalry_id","finished_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rivalries_code_uq" ON "rivalries" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "rivalries_member_key_uq" ON "rivalries" USING btree ("member_key");--> statement-breakpoint
CREATE UNIQUE INDEX "rivalry_members_uq" ON "rivalry_members" USING btree ("rivalry_id","profile_id");--> statement-breakpoint
CREATE INDEX "rivalry_members_profile_idx" ON "rivalry_members" USING btree ("profile_id");--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_rivalry_id_rivalries_id_fk" FOREIGN KEY ("rivalry_id") REFERENCES "public"."rivalries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;