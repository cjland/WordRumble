import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const gamePhase = pgEnum("game_phase", ["LOBBY", "RACING", "FINISHED", "CANCELLED"]);
export const hurdleStatus = pgEnum("hurdle_status", ["ACTIVE", "SOLVED", "MISSED"]);

export type Scoring = "time" | "tries" | "triesTime";

export type GameSettings = {
  /** Seconds added for each missed hurdle. */
  penaltySeconds: number;
  /** True when the host typed the five words. */
  customWords: boolean;
  /** How the winner is decided (older games without it are "time"). */
  scoring?: Scoring;
  /** For "triesTime": seconds added per try. */
  secondsPerTry?: number;
  /** BLANK key for placing letters (default on). */
  blankKey?: boolean;
  /** Everyone gets the same words (default). When false, each racer gets their own five words. */
  sameWords?: boolean;
};

/** A person on a phone, remembered across races by a long-lived cookie (no account). */
export const profiles = pgTable(
  "profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull(),
    name: text("name").notNull(),
    piece: text("piece").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("profiles_token_uq").on(t.tokenHash)],
);

/** A matchup: the same set of people racing again and again ("John vs Sarah"). */
export const rivalries = pgTable(
  "rivalries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Permanent short code for the matchup link (/m/CODE). */
    code: text("code").notNull(),
    /** Sorted profile ids joined with "," — one matchup per set of people. */
    memberKey: text("member_key").notNull(),
    name: text("name").notNull(),
    /** Settings of the last race, used when continuing. */
    settings: jsonb("settings").$type<GameSettings>().notNull(),
    /** Every word already played in this matchup, so new races avoid repeats. */
    usedWords: text("used_words").array().notNull().default(sql`'{}'::text[]`),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastPlayedAt: ts("last_played_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rivalries_code_uq").on(t.code), uniqueIndex("rivalries_member_key_uq").on(t.memberKey)],
);

export const rivalryMembers = pgTable(
  "rivalry_members",
  {
    rivalryId: uuid("rivalry_id")
      .notNull()
      .references(() => rivalries.id, { onDelete: "cascade" }),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("rivalry_members_uq").on(t.rivalryId, t.profileId), index("rivalry_members_profile_idx").on(t.profileId)],
);

/**
 * One row per racer per finished race in a matchup. Kept permanently (games themselves are
 * deleted after 7 days), so matchup stats build up over time.
 */
export const raceResults = pgTable(
  "race_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rivalryId: uuid("rivalry_id")
      .notNull()
      .references(() => rivalries.id, { onDelete: "cascade" }),
    gameCode: text("game_code").notNull(),
    finishedAt: ts("finished_at").notNull(),
    scoring: text("scoring").notNull(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    piece: text("piece").notNull(),
    place: integer("place").notNull(),
    score: integer("score").notNull(),
    totalMs: integer("total_ms").notNull(),
    tries: integer("tries").notNull(),
    solved: integer("solved").notNull(),
    missed: integer("missed").notNull(),
    /** Fastest single solved hurdle in this race (null if none solved). */
    bestHurdleMs: integer("best_hurdle_ms"),
  },
  (t) => [
    uniqueIndex("race_results_game_profile_uq").on(t.gameCode, t.profileId),
    index("race_results_rivalry_idx").on(t.rivalryId, t.finishedAt),
  ],
);

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    phase: gamePhase("phase").notNull().default("LOBBY"),
    settings: jsonb("settings").$type<GameSettings>().notNull(),
    /** The five secret words. Never serialized to a client except as allowed in src/server/state.ts. */
    words: text("words").array().notNull(),
    raceStartsAt: ts("race_starts_at"),
    /** The hurdle everyone is on (0-4). The next one opens only when every racer has finished this one. */
    currentHurdle: integer("current_hurdle").notNull().default(0),
    /** When the current hurdle opens (after its countdown). */
    hurdleOpensAt: ts("hurdle_opens_at"),
    /** Paused by the host: the current hurdle's clock is stopped and guesses are refused. */
    pausedAt: ts("paused_at"),
    /** A ready check in progress: "NEXT" (start the next hurdle) or "RESUME" (after a pause). */
    readyFor: text("ready_for"),
    /** Identifies the current ready check; players who tapped Ready carry the same token. */
    readyToken: text("ready_token"),
    /** Set when someone starts a rematch: phones offer a one-tap join. */
    nextCode: text("next_code"),
    /** The matchup this race belongs to (set when started from one, or when it finishes). */
    rivalryId: uuid("rivalry_id").references(() => rivalries.id, { onDelete: "set null" }),
    /** A player who may run this race from their phone (whoever started a rematch / continued a matchup). */
    captainPlayerId: uuid("captain_player_id"),
    version: integer("version").notNull().default(0),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    finishedAt: ts("finished_at"),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [
    uniqueIndex("games_code_uq").on(t.code),
    index("games_expires_idx").on(t.expiresAt),
    check("games_title_len", sql`char_length(${t.title}) between 1 and 60`),
    check("games_words_len", sql`cardinality(${t.words}) = 5`),
  ],
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    normalizedName: text("normalized_name").notNull(),
    tokenHash: text("token_hash").notNull(),
    piece: text("piece").notNull(),
    readyAt: ts("ready_at"),
    active: boolean("active").notNull().default(true),
    /** Racing in this game (locked in when the race starts). */
    racing: boolean("racing").notNull().default(false),
    isBot: boolean("is_bot").notNull().default(false),
    finishedAt: ts("finished_at"),
    /** Matches games.ready_token once this player has tapped Ready for the current check. */
    readyToken: text("ready_token"),
    /** This racer's own five words when the game gives everyone different words (else null). */
    words: text("words").array(),
    /** The phone's remembered profile (for matchups and stats). */
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("players_game_name_uq").on(t.gameId, t.normalizedName),
    uniqueIndex("players_token_uq").on(t.tokenHash),
    index("players_game_idx").on(t.gameId),
    check("players_name_len", sql`char_length(${t.displayName}) between 1 and 20`),
  ],
);

/** One player's attempt at one hurdle. Created when the previous one ends (or at the start). */
export const hurdles = pgTable(
  "hurdles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    gameId: uuid("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    playerId: uuid("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    status: hurdleStatus("status").notNull().default("ACTIVE"),
    /** When the hurdle opens for guesses (may be a moment in the future during a break). */
    openedAt: ts("opened_at").notNull(),
    endedAt: ts("ended_at"),
    /** Typed guesses (or the missed-hurdle count once missed). */
    attempts: integer("attempts").notNull().default(0),
  },
  (t) => [
    uniqueIndex("hurdles_player_idx_uq").on(t.playerId, t.idx),
    index("hurdles_game_idx").on(t.gameId),
    check("hurdles_idx_range", sql`${t.idx} between 0 and 4`),
  ],
);

export const guesses = pgTable(
  "guesses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hurdleId: uuid("hurdle_id")
      .notNull()
      .references(() => hurdles.id, { onDelete: "cascade" }),
    row: integer("row").notNull(),
    word: text("word").notNull(),
    pattern: text("pattern").notNull(),
    prefilled: boolean("prefilled").notNull().default(false),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("guesses_hurdle_row_uq").on(t.hurdleId, t.row),
    check("guesses_row_range", sql`${t.row} between 0 and 5`),
    check("guesses_word_fmt", sql`${t.word} ~ '^[a-z]{5}$'`),
  ],
);

export const hostSessions = pgTable(
  "host_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("host_sessions_token_uq").on(t.tokenHash)],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    windowStart: ts("window_start").notNull().defaultNow(),
    count: integer("count").notNull().default(0),
  },
  (t) => [index("rate_limits_window_idx").on(t.windowStart)],
);

export type Game = typeof games.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Rivalry = typeof rivalries.$inferSelect;
export type RaceResult = typeof raceResults.$inferSelect;
export type Player = typeof players.$inferSelect;
export type Hurdle = typeof hurdles.$inferSelect;
export type Guess = typeof guesses.$inferSelect;
