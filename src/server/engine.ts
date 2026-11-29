import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { games, guesses, hurdles, players, rivalries, type Game, type GameSettings, type Hurdle, type Player, type Scoring } from "@/db/schema";
import { ANSWERS } from "@/data/answers";
import { newGameCode, newToken, hashToken } from "@/lib/crypto";
import { env } from "@/lib/env";
import { ApiError } from "@/lib/errors";
import { PIECE_IDS } from "@/lib/pieces";
import {
  COUNTDOWN_MS,
  NEXT_HURDLE_COUNTDOWN_MS,
  HURDLE_COUNT,
  SOLVED,
  missedAttempts,
  prefilledWords,
  scoreGuess,
  typedRowsAllowed,
} from "@/lib/rules";
import { isValidWord } from "@/lib/words";
import { normalizeName } from "@/lib/text";
import { recordResults } from "./matchups";

const GAME_TTL_DAYS = 7;
export const MAX_PLAYERS = 30;

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Q = DB | Tx;

async function dbNow(q: Q): Promise<Date> {
  const r = (await q.execute(sql`select now() as now`)) as unknown as { rows: { now: string | Date }[] };
  return new Date(r.rows[0].now);
}

export async function findGame(db: Q, code: string): Promise<Game> {
  const rows = await db.select().from(games).where(eq(games.code, code)).limit(1);
  const game = rows[0];
  if (!game || game.expiresAt < new Date()) throw new ApiError("GAME_NOT_FOUND", "We couldn't find that game. Check the code and try again.");
  return game;
}

/** Picks n different random answers, avoiding `avoid` (e.g. words a matchup has already had) while enough remain. */
export function randomWords(n = HURDLE_COUNT, rand: () => number = Math.random, avoid: readonly string[] = []): string[] {
  const skip = new Set(avoid);
  const pool = ANSWERS.length - skip.size >= n * 4 ? ANSWERS.filter((w) => !skip.has(w)) : ANSWERS;
  const out = new Set<string>();
  while (out.size < n) out.add(pool[Math.floor(rand() * pool.length)]);
  return [...out];
}

export function checkCustomWords(words: string[]): string[] {
  const clean = words.map((w) => w.trim().toLowerCase());
  if (clean.length !== HURDLE_COUNT) throw new ApiError("VALIDATION", `Enter exactly ${HURDLE_COUNT} words.`);
  clean.forEach((w, i) => {
    if (!/^[a-z]{5}$/.test(w)) throw new ApiError("VALIDATION", `Word ${i + 1} must be 5 letters.`);
    if (!isValidWord(w)) throw new ApiError("VALIDATION", `"${w.toUpperCase()}" isn't in the word list.`);
  });
  if (new Set(clean).size !== clean.length) throw new ApiError("VALIDATION", "Use 5 different words.");
  return clean;
}

export async function createGame(
  db: DB,
  input: {
    title: string;
    penaltySeconds: number;
    words?: string[] | null;
    scoring?: Scoring;
    secondsPerTry?: number;
    blankKey?: boolean;
    sameWords?: boolean;
    /** Start this race inside a matchup (continue / rematch). */
    rivalryId?: string | null;
    /** Words to avoid (already played in the matchup). */
    avoid?: readonly string[];
  },
): Promise<Game> {
  const custom = Boolean(input.words?.some((w) => w.trim()));
  if (custom && input.sameWords === false) throw new ApiError("VALIDATION", "Typed words are the same for everyone. Pick random words for different words per player.");
  const words = custom ? checkCustomWords(input.words!) : randomWords(HURDLE_COUNT, Math.random, input.avoid ?? []);
  const settings: GameSettings = {
    penaltySeconds: input.penaltySeconds,
    customWords: custom,
    scoring: input.scoring ?? "time",
    secondsPerTry: input.secondsPerTry ?? 10,
    blankKey: input.blankKey ?? true,
    sameWords: input.sameWords ?? true,
  };
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newGameCode();
    try {
      const [game] = await db
        .insert(games)
        .values({
          code,
          title: input.title,
          settings,
          words,
          rivalryId: input.rivalryId ?? null,
          expiresAt: new Date(Date.now() + GAME_TTL_DAYS * 86400_000),
        })
        .returning();
      return game;
    } catch (err) {
      if (!(err instanceof Error) || !/games_code_uq|unique/i.test(err.message + String((err as { cause?: unknown }).cause ?? ""))) throw err;
    }
  }
  throw new ApiError("INTERNAL", "Couldn't create a game code. Please try again.");
}

/** A rematch: a new game with the same settings and new random words (avoiding the matchup's old ones). */
export async function createRematch(db: DB, game: Game): Promise<Game> {
  if (game.nextCode) return findGame(db, game.nextCode);
  const [r] = game.rivalryId ? await db.select().from(rivalries).where(eq(rivalries.id, game.rivalryId)) : [];
  const next = await createGame(db, {
    rivalryId: game.rivalryId,
    avoid: r?.usedWords ?? [],
    title: game.title,
    penaltySeconds: game.settings.penaltySeconds,
    scoring: game.settings.scoring,
    secondsPerTry: game.settings.secondsPerTry,
    blankKey: game.settings.blankKey,
    sameWords: game.settings.sameWords,
  });
  await db.update(games).set({ nextCode: next.code, version: sql`${games.version} + 1`, updatedAt: new Date() }).where(eq(games.id, game.id));
  return next;
}

export async function joinGame(
  db: DB,
  game: Game,
  input: { name: string; piece: string },
  existing: Player | null,
): Promise<{ player: Player; token: string | null }> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const normalized = normalizeName(name);
  if (!normalized) throw new ApiError("VALIDATION", "Please enter a name.");
  if (!PIECE_IDS.includes(input.piece)) throw new ApiError("VALIDATION", "Pick a game piece.");

  // Rejoin on the same phone: update name/piece in the lobby, otherwise just return the player.
  if (existing && existing.active) {
    if (game.phase !== "LOBBY") return { player: existing, token: null };
    try {
      const [p] = await db
        .update(players)
        .set({ displayName: name, normalizedName: normalized, piece: input.piece })
        .where(eq(players.id, existing.id))
        .returning();
      return { player: p, token: null };
    } catch {
      throw new ApiError("NAME_TAKEN", "Someone already has that name. Try another (add an initial?).");
    }
  }
  if (game.phase !== "LOBBY") throw new ApiError("GAME_CLOSED", "This race has already started. Ask the host for the next one!");

  const count = await db.$count(players, and(eq(players.gameId, game.id), eq(players.active, true)));
  if (count >= MAX_PLAYERS) throw new ApiError("GAME_FULL", "This game is full.");

  const token = newToken();
  try {
    const [player] = await db
      .insert(players)
      .values({
        gameId: game.id,
        displayName: name,
        normalizedName: normalized,
        piece: input.piece,
        tokenHash: hashToken(token, env().SESSION_SECRET),
      })
      .returning();
    await bump(db, game.id);
    return { player, token };
  } catch (err) {
    const msg = err instanceof Error ? err.message + String((err as { cause?: unknown }).cause ?? "") : "";
    if (/players_game_name_uq|unique/i.test(msg)) throw new ApiError("NAME_TAKEN", "Someone already has that name. Try another (add an initial?).");
    throw err;
  }
}

async function bump(db: Q, gameId: string) {
  await db.update(games).set({ version: sql`${games.version} + 1`, updatedAt: new Date() }).where(eq(games.id, gameId));
}

export async function setCaptain(db: DB, gameId: string, playerId: string) {
  await db.update(games).set({ captainPlayerId: playerId }).where(and(eq(games.id, gameId), sql`${games.captainPlayerId} is null`));
}

export async function linkProfile(db: DB, playerId: string, profileId: string) {
  await db.update(players).set({ profileId }).where(eq(players.id, playerId));
}

export async function setReady(db: DB, game: Game, player: Player, ready: boolean) {
  if (game.phase !== "LOBBY") throw new ApiError("WRONG_PHASE", "The race has already started.");
  await db.update(players).set({ readyAt: ready ? new Date() : null }).where(eq(players.id, player.id));
  await bump(db, game.id);
}

export async function removePlayer(db: DB, game: Game, playerId: string) {
  if (game.phase !== "LOBBY") throw new ApiError("WRONG_PHASE", "Players can only be removed before the race starts.");
  await db.delete(players).where(and(eq(players.id, playerId), eq(players.gameId, game.id)));
  await bump(db, game.id);
}

const BOT_NAMES = ["Demo Dot", "Demo Rex", "Demo Lulu", "Demo Ziggy", "Demo Pip", "Demo Bea"];
const BOT_PIECES = ["robot", "rocket", "owl", "frog", "turtle", "bee"];

export async function addDemoBots(db: DB, game: Game, n = 3) {
  if (game.phase !== "LOBBY") throw new ApiError("WRONG_PHASE", "Add demo players before the race starts.");
  const existing = await db.select({ name: players.normalizedName }).from(players).where(eq(players.gameId, game.id));
  const taken = new Set(existing.map((e) => e.name));
  let added = 0;
  for (let i = 0; i < BOT_NAMES.length && added < n; i++) {
    if (taken.has(normalizeName(BOT_NAMES[i]))) continue;
    await db.insert(players).values({
      gameId: game.id,
      displayName: BOT_NAMES[i],
      normalizedName: normalizeName(BOT_NAMES[i]),
      piece: PIECE_IDS.includes(BOT_PIECES[i]) ? BOT_PIECES[i] : PIECE_IDS[i],
      tokenHash: hashToken(newToken(), env().SESSION_SECRET),
      isBot: true,
      readyAt: new Date(),
    });
    added++;
  }
  await bump(db, game.id);
}

/** The words this player is solving: their own (different-words games) or the game's. */
export function wordsFor(game: Game, player: { words: string[] | null }): string[] {
  return player.words && player.words.length === HURDLE_COUNT ? player.words : game.words;
}

async function openHurdle(tx: Tx, game: Game, playerId: string, idx: number, openedAt: Date, words: string[] = game.words) {
  const [h] = await tx
    .insert(hurdles)
    .values({ gameId: game.id, playerId, idx, openedAt })
    .onConflictDoNothing()
    .returning();
  if (!h) return;
  const pre = prefilledWords(idx, words);
  if (pre.length) {
    await tx.insert(guesses).values(
      pre.map((word, row) => ({ hurdleId: h.id, row, word, pattern: scoreGuess(word, words[idx]), prefilled: true })),
    );
  }
}

/** Opens hurdle `idx` for every racer at the same moment. */
async function openRound(tx: Tx, game: Game, idx: number, opensAt: Date) {
  const racers = await tx
    .select({ id: players.id, words: players.words })
    .from(players)
    .where(and(eq(players.gameId, game.id), eq(players.racing, true), eq(players.active, true)));
  for (const p of racers) await openHurdle(tx, game, p.id, idx, opensAt, wordsFor(game, p));
  await tx
    .update(games)
    .set({ currentHurdle: idx, hurdleOpensAt: opensAt, version: sql`${games.version} + 1`, updatedAt: new Date() })
    .where(eq(games.id, game.id));
}

/**
 * Called with the game row locked. If every racer has finished the current hurdle, opens the next
 * one for everyone after a countdown (or ends the race after the final hurdle).
 */
async function advanceIfRoundDone(tx: Tx, game: Game, now: Date): Promise<boolean> {
  const [r] = (
    (await tx.execute(sql`
      select count(*)::int as left from ${hurdles} h
      join ${players} p on p.id = h.player_id
      where h.game_id = ${game.id} and h.idx = ${game.currentHurdle} and h.status = 'ACTIVE'
        and p.racing and p.active
    `)) as unknown as { rows: { left: number }[] }
  ).rows;
  if (r.left > 0) return false;
  if (game.currentHurdle >= HURDLE_COUNT - 1) {
    await finish(tx, game.id);
  } else if (game.readyFor !== "NEXT") {
    // Everyone's done: ask everyone to confirm they're ready for the next hurdle.
    await tx
      .update(games)
      .set({ readyFor: "NEXT", readyToken: newToken(), version: sql`${games.version} + 1`, updatedAt: now })
      .where(eq(games.id, game.id));
  }
  return true;
}

/** Racers who still need to tap Ready for the current check (finished racers don't). */
async function notReady(tx: Tx, game: Game): Promise<Player[]> {
  const racers = await tx
    .select()
    .from(players)
    .where(and(eq(players.gameId, game.id), eq(players.racing, true), eq(players.active, true)));
  return racers.filter((p) => !p.finishedAt && p.readyToken !== game.readyToken);
}

/** Carries out the ready check: opens the next hurdle, or resumes after a pause. */
async function proceed(tx: Tx, game: Game, now: Date) {
  const opensAt = new Date(now.getTime() + NEXT_HURDLE_COUNTDOWN_MS);
  if (game.readyFor === "NEXT") {
    await tx.update(games).set({ readyFor: null, readyToken: null }).where(eq(games.id, game.id));
    await openRound(tx, game, game.currentHurdle + 1, opensAt);
  } else if (game.readyFor === "RESUME" && game.pausedAt) {
    // Move the open hurdles' start forward by the paused time, so the pause never counts.
    const shiftMs = opensAt.getTime() - game.pausedAt.getTime();
    await tx.execute(sql`
      update ${hurdles} set opened_at = opened_at + make_interval(secs => ${shiftMs / 1000})
      where game_id = ${game.id} and idx = ${game.currentHurdle} and status = 'ACTIVE'
    `);
    await tx
      .update(games)
      .set({ pausedAt: null, readyFor: null, readyToken: null, hurdleOpensAt: opensAt, version: sql`${games.version} + 1`, updatedAt: now })
      .where(eq(games.id, game.id));
  }
}

async function lockGame(tx: Tx, gameId: string): Promise<Game> {
  const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
  if (!game) throw new ApiError("GAME_NOT_FOUND", "Game not found.");
  return game;
}

/** A player taps Ready (for the next hurdle, or to continue after a pause). */
export async function checkIn(db: DB, gameId: string, playerId: string) {
  await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (game.phase !== "RACING" || !game.readyFor || !game.readyToken) return;
    await tx.update(players).set({ readyToken: game.readyToken }).where(and(eq(players.id, playerId), eq(players.gameId, game.id)));
    await bump(tx, game.id);
    if ((await notReady(tx, game)).length === 0) await proceed(tx, game, await dbNow(tx));
  });
}

/** Host: go ahead without waiting for everyone to tap Ready. */
export async function proceedNow(db: DB, gameId: string) {
  await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (game.phase !== "RACING" || !game.readyFor) throw new ApiError("CONFLICT", "Nothing is waiting to start.");
    await proceed(tx, game, await dbNow(tx));
  });
}

/** Host: pause the current hurdle. Boards lock and the clock stops. */
export async function pauseRace(db: DB, gameId: string) {
  await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (game.phase !== "RACING") throw new ApiError("WRONG_PHASE", "The race isn't running.");
    if (game.pausedAt) return;
    if (game.readyFor === "NEXT") throw new ApiError("CONFLICT", "Between hurdles the game already waits for everyone.");
    const now = await dbNow(tx);
    if (game.hurdleOpensAt && now < game.hurdleOpensAt) throw new ApiError("NOT_OPEN", "Wait for the hurdle to start, then pause.");
    await tx.update(games).set({ pausedAt: now, version: sql`${games.version} + 1`, updatedAt: now }).where(eq(games.id, game.id));
  });
}

/** Host: ask everyone to tap Ready; the hurdle continues when they all have. */
export async function resumeRace(db: DB, gameId: string) {
  await db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    if (!game.pausedAt) throw new ApiError("CONFLICT", "The game isn't paused.");
    if (game.readyFor === "RESUME") return;
    await tx
      .update(games)
      .set({ readyFor: "RESUME", readyToken: newToken(), version: sql`${games.version} + 1`, updatedAt: new Date() })
      .where(eq(games.id, game.id));
  });
}

/** Starts the race for every ready player, after a countdown everyone sees. */
export async function startRace(db: DB, gameId: string, opts: { allowUnready: boolean }) {
  await db.transaction(async (tx) => {
    const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
    if (game.phase !== "LOBBY") throw new ApiError("WRONG_PHASE", "The race has already started.");
    const roster = await tx.select().from(players).where(and(eq(players.gameId, game.id), eq(players.active, true)));
    const ready = roster.filter((p) => p.readyAt);
    if (ready.length === 0) throw new ApiError("NOT_ENOUGH_PLAYERS", "Nobody is ready yet.");
    if (ready.length < roster.length && !opts.allowUnready) {
      throw new ApiError("UNREADY_PLAYERS", "Some players aren't ready yet.", { notReady: roster.length - ready.length });
    }
    const now = await dbNow(tx);
    const startsAt = new Date(now.getTime() + COUNTDOWN_MS);
    const different = game.settings.sameWords === false;
    const [r] = game.rivalryId ? await tx.select().from(rivalries).where(eq(rivalries.id, game.rivalryId)) : [];
    const avoid = r?.usedWords ?? [];
    for (const p of ready) {
      // Different-words games: each racer gets their own five words.
      await tx
        .update(players)
        .set({ racing: true, words: different ? randomWords(HURDLE_COUNT, Math.random, avoid) : null })
        .where(eq(players.id, p.id));
    }
    await tx
      .update(games)
      .set({ phase: "RACING", raceStartsAt: startsAt, updatedAt: now })
      .where(eq(games.id, game.id));
    await openRound(tx, game, 0, startsAt);
  });
}

export async function endRace(db: DB, gameId: string) {
  await db.transaction(async (tx) => {
    const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
    if (game.phase === "FINISHED") return;
    if (game.phase !== "RACING") throw new ApiError("WRONG_PHASE", "The race hasn't started.");
    await finish(tx, game.id);
  });
}

/**
 * Close an open race. In the lobby it's cancelled (everyone sees it was closed); mid-race it ends
 * with the results so far (like End race, it doesn't count toward a matchup). Closed races stay
 * in History until deleted.
 */
export async function closeRace(db: DB, gameId: string) {
  await db.transaction(async (tx) => {
    const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
    if (game.phase === "FINISHED" || game.phase === "CANCELLED") return;
    if (game.phase === "RACING") return finish(tx, game.id);
    const now = await dbNow(tx);
    await tx
      .update(games)
      .set({ phase: "CANCELLED", finishedAt: now, version: sql`${games.version} + 1`, updatedAt: now })
      .where(eq(games.id, game.id));
  });
}

/**
 * Host: close the current hurdle for anyone still on it (counted as missed, with the penalty),
 * so a stuck or absent player doesn't hold everyone up.
 */
export async function endHurdle(db: DB, gameId: string) {
  await db.transaction(async (tx) => {
    const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
    if (game.phase !== "RACING") throw new ApiError("WRONG_PHASE", "The race isn't running.");
    if (game.pausedAt) throw new ApiError("PAUSED", "Resume the game first.");
    const now = await dbNow(tx);
    if (game.hurdleOpensAt && now < game.hurdleOpensAt) throw new ApiError("NOT_OPEN", "This hurdle hasn't started yet.");
    const open = await tx
      .select()
      .from(hurdles)
      .where(and(eq(hurdles.gameId, game.id), eq(hurdles.idx, game.currentHurdle), eq(hurdles.status, "ACTIVE")));
    for (const h of open) {
      await tx.update(hurdles).set({ status: "MISSED", attempts: missedAttempts(h.idx), endedAt: now }).where(eq(hurdles.id, h.id));
      if (h.idx === HURDLE_COUNT - 1) await tx.update(players).set({ finishedAt: now }).where(eq(players.id, h.playerId));
    }
    await advanceIfRoundDone(tx, game, now);
    await bump(tx, game.id);
  });
}

async function finish(tx: Tx, gameId: string) {
  const now = await dbNow(tx);
  await tx
    .update(games)
    .set({ phase: "FINISHED", finishedAt: now, version: sql`${games.version} + 1`, updatedAt: now })
    .where(eq(games.id, gameId));
  // Save the results into the players' matchup (only when everyone finished the race).
  await recordResults(tx, gameId, now);
}

export type GuessResult = {
  idx: number;
  row: number;
  word: string;
  pattern: string;
  status: Hurdle["status"];
  answer: string | null;
  finishedRace: boolean;
};

/**
 * Checks one guess for the player's current hurdle. The game row is locked for the whole
 * transaction, so guesses in one race are handled one at a time: a double tap can't add a row
 * twice, and when the last two players finish a hurdle together exactly one of them opens the next.
 * `row` is the row the phone is typing into; a repeated submission returns the stored result.
 */
export async function submitGuess(
  db: DB,
  gameId: string,
  playerId: string,
  input: { idx: number; row: number; word: string },
): Promise<GuessResult> {
  const word = input.word.toLowerCase();
  if (!/^[a-z]{5}$/.test(word)) throw new ApiError("VALIDATION", "Guesses are 5 letters.");
  return db.transaction(async (tx) => {
    const [game] = await tx.select().from(games).where(eq(games.id, gameId)).for("update");
    const [player] = await tx.select().from(players).where(eq(players.id, playerId));
    if (!player || !game || player.gameId !== game.id) throw new ApiError("NOT_FOUND", "Player not found.");
    if (game.phase === "FINISHED") throw new ApiError("RACE_OVER", "The race is over!");
    if (game.phase !== "RACING" || !player.racing) throw new ApiError("WRONG_PHASE", "You're not in this race.");
    if (game.pausedAt) throw new ApiError("PAUSED", "The game is paused.");

    const [h] = await tx
      .select()
      .from(hurdles)
      .where(and(eq(hurdles.playerId, player.id), eq(hurdles.idx, input.idx)))
      .limit(1);
    if (!h) throw new ApiError("NOT_OPEN", "Waiting for everyone to finish this hurdle.");
    const rows = await tx.select().from(guesses).where(eq(guesses.hurdleId, h.id)).orderBy(asc(guesses.row));
    const answer = wordsFor(game, player)[h.idx];

    // Repeated submission (double tap, retry after a lost response): return what's stored.
    const same = rows.find((r) => r.row === input.row);
    if (same) {
      if (same.word !== word) throw new ApiError("CONFLICT", "Your board is out of date. Refreshing…");
      return result(h, same.row, same.word, same.pattern, answer, Boolean(player.finishedAt));
    }
    if (h.status !== "ACTIVE") throw new ApiError("CONFLICT", "That hurdle is already done.");
    if (input.row !== rows.length) throw new ApiError("CONFLICT", "Your board is out of date. Refreshing…");

    const now = await dbNow(tx);
    if (now < h.openedAt) throw new ApiError("NOT_OPEN", "Get ready… the next hurdle is about to start.");
    if (!isValidWord(word)) throw new ApiError("NOT_A_WORD", "Not in word list");

    const pattern = scoreGuess(word, answer);
    await tx.insert(guesses).values({ hurdleId: h.id, row: rows.length, word, pattern });
    const typed = rows.filter((r) => !r.prefilled).length + 1;
    const solved = pattern === SOLVED;
    const out = solved || typed >= typedRowsAllowed(h.idx);

    let updated: Hurdle = { ...h, attempts: typed };
    let finishedRace = false;
    if (!out) {
      await tx.update(hurdles).set({ attempts: typed }).where(eq(hurdles.id, h.id));
    } else {
      const status = solved ? "SOLVED" : "MISSED";
      const attempts = solved ? typed : missedAttempts(h.idx);
      [updated] = await tx.update(hurdles).set({ status, attempts, endedAt: now }).where(eq(hurdles.id, h.id)).returning();
      if (h.idx === HURDLE_COUNT - 1) {
        finishedRace = true;
        await tx.update(players).set({ finishedAt: now }).where(eq(players.id, player.id));
      }
      await advanceIfRoundDone(tx, game, now);
      await bump(tx, game.id);
    }
    return result(updated, rows.length, word, pattern, answer, finishedRace);
  });
}

/**
 * A racer gives up on their current hurdle: it counts as missed (word revealed, penalty), exactly
 * as if they'd used every row, and the round moves on once everyone is done.
 */
export async function giveUp(db: DB, gameId: string, playerId: string, idx: number): Promise<{ answer: string }> {
  return db.transaction(async (tx) => {
    const game = await lockGame(tx, gameId);
    const [player] = await tx.select().from(players).where(eq(players.id, playerId));
    if (!player || player.gameId !== game.id) throw new ApiError("NOT_FOUND", "Player not found.");
    if (game.phase !== "RACING" || !player.racing) throw new ApiError("WRONG_PHASE", "You're not in this race.");
    if (game.pausedAt) throw new ApiError("PAUSED", "The game is paused.");
    const [h] = await tx
      .select()
      .from(hurdles)
      .where(and(eq(hurdles.playerId, player.id), eq(hurdles.idx, idx)))
      .limit(1);
    const answer = wordsFor(game, player)[idx];
    if (!h) throw new ApiError("NOT_OPEN", "That hurdle hasn't started.");
    if (h.status !== "ACTIVE") return { answer };
    const now = await dbNow(tx);
    if (now < h.openedAt) throw new ApiError("NOT_OPEN", "Wait for the hurdle to start.");
    await tx.update(hurdles).set({ status: "MISSED", attempts: missedAttempts(h.idx), endedAt: now }).where(eq(hurdles.id, h.id));
    if (h.idx === HURDLE_COUNT - 1) await tx.update(players).set({ finishedAt: now }).where(eq(players.id, player.id));
    await advanceIfRoundDone(tx, game, now);
    await bump(tx, game.id);
    return { answer };
  });
}

function result(h: Hurdle, row: number, word: string, pattern: string, answer: string, finishedRace: boolean): GuessResult {
  return {
    idx: h.idx,
    row,
    word,
    pattern,
    status: h.status,
    answer: h.status === "ACTIVE" ? null : answer,
    finishedRace,
  };
}

/**
 * Demo bots: each bot guesses every few seconds with a simple solver, so one person can try a
 * whole race. Advanced lazily whenever the host or TV polls (no background timers on Vercel).
 */
export async function tickBots(db: DB, game: Game) {
  if (game.phase !== "RACING") return;
  if (game.readyFor && game.readyToken) {
    // Demo players tap Ready right away.
    const waiting = await db
      .select({ id: players.id })
      .from(players)
      .where(and(eq(players.gameId, game.id), eq(players.isBot, true), eq(players.racing, true), sql`${players.readyToken} is distinct from ${game.readyToken}`));
    for (const b of waiting) await checkIn(db, game.id, b.id);
    return;
  }
  if (game.pausedAt) return;
  const bots = await db
    .select()
    .from(players)
    .where(and(eq(players.gameId, game.id), eq(players.isBot, true), eq(players.racing, true)));
  const now = Date.now();
  for (const bot of bots) {
    if (bot.finishedAt) continue;
    const [h] = await db
      .select()
      .from(hurdles)
      .where(and(eq(hurdles.playerId, bot.id), eq(hurdles.status, "ACTIVE")))
      .limit(1);
    if (!h || h.openedAt.getTime() > now) continue;
    const rows = await db.select().from(guesses).where(eq(guesses.hurdleId, h.id)).orderBy(asc(guesses.row));
    const speed = 5000 + (parseInt(bot.id.slice(0, 4), 16) % 9000); // 5-14 s per guess, fixed per bot
    const typed = rows.filter((r) => !r.prefilled).length;
    if (now - h.openedAt.getTime() < speed * (typed + 1)) continue;
    const word = botGuess(rows, wordsFor(game, bot)[h.idx], bot.id + h.idx + typed);
    try {
      await submitGuess(db, game.id, bot.id, { idx: h.idx, row: rows.length, word });
    } catch {
      /* another poll got there first */
    }
  }
}

function botGuess(rows: { word: string; pattern: string }[], answer: string, seed: string): string {
  let n = 0;
  for (const c of seed) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const fits = ANSWERS.filter((w) => rows.every((r) => scoreGuess(r.word, w) === r.pattern) && !rows.some((r) => r.word === w));
  // A little human error: sometimes a bot wastes a guess.
  if (fits.length > 1 && n % 5 === 0) {
    const decoys = ANSWERS.filter((w) => w !== answer && !rows.some((r) => r.word === w));
    return decoys[n % decoys.length];
  }
  return fits.length ? fits[n % fits.length] : answer;
}

/** Safety net (host/TV polls): move the race on if everyone has finished the current hurdle. */
export async function finishIfAllDone(db: DB, game: Game) {
  if (game.phase !== "RACING") return;
  await db.transaction(async (tx) => {
    const [g] = await tx.select().from(games).where(eq(games.id, game.id)).for("update");
    if (g.phase !== "RACING" || g.pausedAt || g.readyFor) return;
    const now = await dbNow(tx);
    if (g.hurdleOpensAt && now < g.hurdleOpensAt) return;
    await advanceIfRoundDone(tx, g, now);
  });
}

export async function deleteGame(db: DB, gameId: string) {
  await db.delete(games).where(eq(games.id, gameId));
}

export async function deleteExpired(db: DB) {
  await db.delete(games).where(sql`${games.expiresAt} < now()`);
}

export async function listGames(db: DB) {
  const r = (await db.execute(sql`
    select g.code, g.title, g.phase, g.created_at as "createdAt",
           (select count(*)::int from ${players} p where p.game_id = g.id and p.active) as players
    from ${games} g where g.expires_at > now() order by g.created_at desc limit 30
  `)) as unknown as { rows: { code: string; title: string; phase: string; createdAt: string; players: number }[] };
  return r.rows;
}
