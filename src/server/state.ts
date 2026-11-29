import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { games, guesses, hurdles, players, rivalries, type Game, type Guess, type Hurdle, type Player } from "@/db/schema";
import { displayKey } from "@/lib/crypto";
import { wordsFor } from "./engine";
import type { GameStateDTO, MeDTO, PublicHurdleDTO, RacerDTO } from "@/lib/dto";
import { demoToolsEnabled, env } from "@/lib/env";
import { HURDLE_COUNT, rank, summarize, typedRowsAllowed, type HurdleResult, type ScoringRules } from "@/lib/rules";

export type View = "player" | "display" | "host";

function hurdleMs(h: Hurdle): number | null {
  return h.endedAt ? Math.max(0, h.endedAt.getTime() - h.openedAt.getTime()) : null;
}

export async function buildState(db: DB, game: Game, view: View, me: Player | null, amHost = view === "host"): Promise<GameStateDTO> {
  const roster = await db.select().from(players).where(eq(players.gameId, game.id)).orderBy(asc(players.joinedAt));
  const active = roster.filter((p) => p.active);
  const hs = game.phase === "LOBBY" ? [] : await db.select().from(hurdles).where(eq(hurdles.gameId, game.id));
  const gs: Guess[] = hs.length
    ? await db
        .select()
        .from(guesses)
        .where(inArray(guesses.hurdleId, hs.map((h) => h.id)))
        .orderBy(asc(guesses.row))
    : [];
  const rowsBy = new Map<string, Guess[]>();
  for (const g of gs) rowsBy.set(g.hurdleId, [...(rowsBy.get(g.hurdleId) ?? []), g]);
  const hurdlesBy = new Map<string, Hurdle[]>();
  for (const h of hs) hurdlesBy.set(h.playerId, [...(hurdlesBy.get(h.playerId) ?? []), h]);

  const over = game.phase === "FINISHED" || game.phase === "CANCELLED";
  /** A hurdle's word is shown to everyone once every racer is past it. */
  const revealed = (i: number) => over || i < game.currentHurdle || (i === game.currentHurdle && game.readyFor === "NEXT");
  const rules: ScoringRules = {
    scoring: game.settings.scoring ?? "time",
    secondsPerTry: game.settings.secondsPerTry ?? 10,
    penaltySeconds: game.settings.penaltySeconds,
  };
  const racers = active.map((p) => {
    const mine = (hurdlesBy.get(p.id) ?? []).sort((a, b) => a.idx - b.idx);
    const pub: PublicHurdleDTO[] = Array.from({ length: HURDLE_COUNT }, (_, idx) => {
      const h = mine.find((x) => x.idx === idx);
      if (!h) return { idx, status: "PENDING", attempts: 0, ms: null, openedAt: null, patterns: [], prefilledRows: 0, word: null };
      const rows = rowsBy.get(h.id) ?? [];
      return {
        idx,
        status: h.status,
        attempts: h.attempts,
        ms: hurdleMs(h),
        openedAt: h.openedAt.toISOString(),
        patterns: rows.map((r) => r.pattern),
        prefilledRows: rows.filter((r) => r.prefilled).length,
        word: revealed(idx) ? wordsFor(game, p)[idx].toUpperCase() : null,
      };
    });
    const results: HurdleResult[] = pub.map((h) => ({ index: h.idx, status: h.status, attempts: h.attempts, ms: h.ms }));
    const sum = summarize(p.id, p.displayName, results, rules);
    return { p, pub, sum };
  });

  const ranked = rank(racers.filter((r) => r.p.racing).map((r) => r.sum));
  const placeOf = new Map(ranked.map((r) => [r.id, r.place]));
  const order = new Map(ranked.map((r, i) => [r.id, i]));

  const racerDtos: RacerDTO[] = racers
    .map(({ p, pub, sum }) => ({
      id: p.id,
      name: p.displayName,
      piece: p.piece,
      isBot: p.isBot,
      ready: Boolean(p.readyAt),
      racing: p.racing,
      finished: Boolean(p.finishedAt),
      finishedAt: p.finishedAt?.toISOString() ?? null,
      place: placeOf.get(p.id) ?? null,
      hurdlesDone: sum.hurdlesDone,
      missed: sum.missed,
      attempts: sum.attempts,
      totalMs: sum.totalMs,
      score: sum.score,
      checkedIn: Boolean(game.readyToken && p.readyToken === game.readyToken),
      hurdles: pub,
    }))
    .sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9));

  const same = game.settings.sameWords !== false;
  const state: GameStateDTO = {
    code: game.code,
    title: game.title,
    phase: game.phase,
    version: game.version,
    serverNow: new Date().toISOString(),
    raceStartsAt: game.raceStartsAt?.toISOString() ?? null,
    currentHurdle: game.currentHurdle,
    hurdleOpensAt: game.hurdleOpensAt?.toISOString() ?? null,
    finishedAt: game.finishedAt?.toISOString() ?? null,
    penaltySeconds: game.settings.penaltySeconds,
    scoring: rules.scoring,
    secondsPerTry: rules.secondsPerTry,
    blankKey: game.settings.blankKey !== false,
    sameWords: same,
    paused: Boolean(game.pausedAt),
    readyFor: (game.readyFor as "NEXT" | "RESUME" | null) ?? null,
    amHost,
    racers: racerDtos,
    words: over && same ? game.words.map((w) => w.toUpperCase()) : null,
    // A hurdle's word is shown to all once every racer is past it.
    roundWords: game.words.map((w, i) => (same && revealed(i) ? w.toUpperCase() : null)),
    nextCode: game.nextCode,
    matchupCode: null,
  };
  if (game.rivalryId) {
    const [r] = await db.select({ code: rivalries.code }).from(rivalries).where(eq(rivalries.id, game.rivalryId));
    state.matchupCode = r?.code ?? null;
  }

  if (view !== "player" && game.nextCode) {
    const [next] = await db.select({ id: games.id }).from(games).where(eq(games.code, game.nextCode)).limit(1);
    if (next) state.nextDisplayKey = displayKey(next.id, env().SESSION_SECRET);
  }
  if (view === "player" && me) state.me = buildMe(game, me, hurdlesBy.get(me.id) ?? [], rowsBy, over);
  if (view === "host" || (view === "player" && amHost)) {
    state.host = {
      displayKey: displayKey(game.id, env().SESSION_SECRET),
      customWords: game.settings.customWords,
      demoTools: demoToolsEnabled(),
    };
  }
  return state;
}

function buildMe(game: Game, me: Player, mine: Hurdle[], rowsBy: Map<string, Guess[]>, over: boolean): MeDTO & { isBot: boolean; checkedIn: boolean } {
  return {
    checkedIn: Boolean(game.readyToken && me.readyToken === game.readyToken),
    id: me.id,
    isBot: me.isBot,
    name: me.displayName,
    piece: me.piece,
    ready: Boolean(me.readyAt),
    racing: me.racing,
    finishedAt: me.finishedAt?.toISOString() ?? null,
    hurdles: Array.from({ length: HURDLE_COUNT }, (_, idx) => {
      const h = mine.find((x) => x.idx === idx);
      if (!h) {
        return { idx, status: "PENDING", attempts: 0, ms: null, openedAt: null, endedAt: null, rows: [], typedAllowed: typedRowsAllowed(idx), answer: null };
      }
      const rows = (rowsBy.get(h.id) ?? []).map((r) => ({ word: r.word.toUpperCase(), pattern: r.pattern, prefilled: r.prefilled }));
      return {
        idx,
        status: h.status,
        attempts: h.attempts,
        ms: hurdleMs(h),
        openedAt: h.openedAt.toISOString(),
        endedAt: h.endedAt?.toISOString() ?? null,
        rows,
        typedAllowed: typedRowsAllowed(idx),
        // The word is revealed only once this player is done with this hurdle (or the race is over).
        answer: h.status !== "ACTIVE" || over ? wordsFor(game, me)[idx].toUpperCase() : null,
      };
    }),
  };
}
