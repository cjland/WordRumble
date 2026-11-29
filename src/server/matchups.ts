import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { games, hurdles, players, raceResults, rivalries, rivalryMembers, type Game, type Rivalry } from "@/db/schema";
import { newGameCode } from "@/lib/crypto";
import { HURDLE_COUNT, rank, summarize, type HurdleResult, type ScoringRules } from "@/lib/rules";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Q = DB | Tx;

export function matchupName(names: string[]): string {
  if (names.length <= 2) return names.join(" vs ");
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

/**
 * Called inside the transaction that finishes a race. If everyone who raced finished all five
 * hurdles and every racer has a remembered profile, the results go into the matchup for that set
 * of people (created the first time they finish a race together). Races the host ended early
 * don't count.
 */
export async function recordResults(tx: Tx, gameId: string, finishedAt: Date) {
  const [game] = await tx.select().from(games).where(eq(games.id, gameId));
  const racers = await tx
    .select()
    .from(players)
    .where(and(eq(players.gameId, gameId), eq(players.racing, true), eq(players.active, true)));
  if (racers.length < 2) return;
  if (racers.some((p) => !p.profileId || !p.finishedAt)) return;
  const profileIds = [...new Set(racers.map((p) => p.profileId!))];
  if (profileIds.length !== racers.length) return; // one phone playing twice: don't count

  const hs = await tx.select().from(hurdles).where(eq(hurdles.gameId, gameId));
  const rules: ScoringRules = {
    scoring: game.settings.scoring ?? "time",
    secondsPerTry: game.settings.secondsPerTry ?? 10,
    penaltySeconds: game.settings.penaltySeconds,
  };
  const rows = racers.map((p) => {
    const mine = hs.filter((h) => h.playerId === p.id);
    const results: HurdleResult[] = Array.from({ length: HURDLE_COUNT }, (_, idx) => {
      const h = mine.find((x) => x.idx === idx);
      return {
        index: idx,
        status: h?.status ?? "PENDING",
        attempts: h?.attempts ?? 0,
        ms: h?.endedAt ? h.endedAt.getTime() - h.openedAt.getTime() : null,
      };
    });
    const solvedMs = results.filter((r) => r.status === "SOLVED" && r.ms !== null).map((r) => r.ms!);
    return { p, sum: summarize(p.id, p.displayName, results, rules), solved: solvedMs.length, best: solvedMs.length ? Math.min(...solvedMs) : null };
  });
  const ranked = new Map(rank(rows.map((r) => r.sum)).map((r) => [r.id, r.place]));

  const memberKey = [...profileIds].sort().join(",");
  const name = matchupName(racers.sort((a, b) => a.joinedAt.getTime() - b.joinedAt.getTime()).map((p) => p.displayName));
  const used = [...new Set([...game.words, ...racers.flatMap((p) => p.words ?? [])])];

  let [rivalry] = await tx.select().from(rivalries).where(eq(rivalries.memberKey, memberKey)).limit(1);
  if (!rivalry) {
    for (let i = 0; i < 5 && !rivalry; i++) {
      [rivalry] = await tx
        .insert(rivalries)
        .values({ code: newGameCode(), memberKey, name, settings: game.settings, usedWords: used, lastPlayedAt: finishedAt })
        .onConflictDoNothing()
        .returning();
    }
    if (!rivalry) [rivalry] = await tx.select().from(rivalries).where(eq(rivalries.memberKey, memberKey)).limit(1);
    await tx
      .insert(rivalryMembers)
      .values(profileIds.map((profileId) => ({ rivalryId: rivalry.id, profileId })))
      .onConflictDoNothing();
  } else {
    await tx
      .update(rivalries)
      .set({
        settings: game.settings,
        lastPlayedAt: finishedAt,
        usedWords: sql`(select array(select distinct unnest(${rivalries.usedWords} || ${sql.param(used)}::text[])))`,
      })
      .where(eq(rivalries.id, rivalry.id));
  }

  await tx
    .insert(raceResults)
    .values(
      rows.map(({ p, sum, solved, best }) => ({
        rivalryId: rivalry.id,
        gameCode: game.code,
        finishedAt,
        scoring: rules.scoring,
        profileId: p.profileId!,
        name: p.displayName,
        piece: p.piece,
        place: ranked.get(p.id) ?? rows.length,
        score: Math.round(sum.score),
        totalMs: Math.round(sum.totalMs),
        tries: sum.attempts,
        solved,
        missed: sum.missed,
        bestHurdleMs: best === null ? null : Math.round(best),
      })),
    )
    .onConflictDoNothing();
  await tx.update(games).set({ rivalryId: rivalry.id }).where(eq(games.id, gameId));
}

export async function findRivalry(db: Q, code: string): Promise<Rivalry | null> {
  const [r] = await db.select().from(rivalries).where(eq(rivalries.code, code)).limit(1);
  return r ?? null;
}

export async function isMember(db: Q, rivalryId: string, profileId: string | null | undefined): Promise<boolean> {
  if (!profileId) return false;
  const [m] = await db
    .select({ id: rivalryMembers.profileId })
    .from(rivalryMembers)
    .where(and(eq(rivalryMembers.rivalryId, rivalryId), eq(rivalryMembers.profileId, profileId)))
    .limit(1);
  return Boolean(m);
}

/** The matchup's race still in its lobby or running, if any. */
export async function activeGame(db: Q, rivalryId: string): Promise<Game | null> {
  const [g] = await db
    .select()
    .from(games)
    .where(and(eq(games.rivalryId, rivalryId), inArray(games.phase, ["LOBBY", "RACING"]), sql`${games.expiresAt} > now()`))
    .orderBy(desc(games.createdAt))
    .limit(1);
  return g ?? null;
}

export type MatchupRaceDTO = {
  gameCode: string;
  finishedAt: string;
  scoring: string;
  results: {
    profileId: string;
    name: string;
    piece: string;
    place: number;
    score: number;
    totalMs: number;
    tries: number;
    solved: number;
    missed: number;
    bestHurdleMs: number | null;
  }[];
};

export type MatchupMemberDTO = { profileId: string; name: string; piece: string };

export type MatchupDTO = {
  code: string;
  name: string;
  scoringLast: string;
  members: MatchupMemberDTO[];
  /** Newest first. */
  races: MatchupRaceDTO[];
  activeGame: { code: string; phase: string } | null;
  me: string | null;
  canStart: boolean;
};

/** Everything the matchup page needs; stats are worked out on the phone (in its own time zone). */
export async function matchupData(db: Q, r: Rivalry, me: string | null, canStart: boolean, limit = 400): Promise<MatchupDTO> {
  const rows = await db
    .select()
    .from(raceResults)
    .where(eq(raceResults.rivalryId, r.id))
    .orderBy(desc(raceResults.finishedAt))
    .limit(limit * 8);
  const byGame = new Map<string, MatchupRaceDTO>();
  for (const row of rows) {
    let race = byGame.get(row.gameCode);
    if (!race) {
      race = { gameCode: row.gameCode, finishedAt: row.finishedAt.toISOString(), scoring: row.scoring, results: [] };
      byGame.set(row.gameCode, race);
    }
    race.results.push({
      profileId: row.profileId,
      name: row.name,
      piece: row.piece,
      place: row.place,
      score: row.score,
      totalMs: row.totalMs,
      tries: row.tries,
      solved: row.solved,
      missed: row.missed,
      bestHurdleMs: row.bestHurdleMs,
    });
  }
  const races = [...byGame.values()].slice(0, limit);
  // Members with their latest name and racer.
  const memberRows = await db.select({ profileId: rivalryMembers.profileId }).from(rivalryMembers).where(eq(rivalryMembers.rivalryId, r.id));
  const latest = new Map<string, MatchupMemberDTO>();
  for (const race of races) for (const x of race.results) if (!latest.has(x.profileId)) latest.set(x.profileId, { profileId: x.profileId, name: x.name, piece: x.piece });
  const members = memberRows.map((m) => latest.get(m.profileId) ?? { profileId: m.profileId, name: "?", piece: "fox" });
  const g = await activeGame(db, r.id);
  return {
    code: r.code,
    name: r.name,
    scoringLast: r.settings.scoring ?? "time",
    members,
    races,
    activeGame: g ? { code: g.code, phase: g.phase } : null,
    me,
    canStart,
  };
}

export type MatchupListItem = {
  code: string;
  name: string;
  lastPlayedAt: string;
  races: number;
  /** Wins per member, best first. */
  wins: { name: string; piece: string; wins: number }[];
};

/** Matchups for one phone's profile (or all of them, for the host). */
export async function listMatchups(db: Q, profileId: string | null): Promise<MatchupListItem[]> {
  const rs = profileId
    ? await db
        .select({ r: rivalries })
        .from(rivalries)
        .innerJoin(rivalryMembers, eq(rivalryMembers.rivalryId, rivalries.id))
        .where(eq(rivalryMembers.profileId, profileId))
        .orderBy(desc(rivalries.lastPlayedAt))
        .limit(30)
        .then((x) => x.map((y) => y.r))
    : await db.select().from(rivalries).orderBy(desc(rivalries.lastPlayedAt)).limit(50);
  if (!rs.length) return [];
  // A win is an outright first place (a shared first place is a draw).
  const stats = (await db.execute(sql`
    with r as (
      select *, count(*) filter (where place = 1) over (partition by game_code) as firsts
      from ${raceResults}
      where rivalry_id in (${sql.join(rs.map((r) => sql`${r.id}`), sql`, `)})
    )
    select rivalry_id, profile_id,
           (array_agg(name order by finished_at desc))[1] as name,
           (array_agg(piece order by finished_at desc))[1] as piece,
           count(*) filter (where place = 1 and firsts = 1)::int as wins,
           count(distinct game_code)::int as races
    from r
    group by rivalry_id, profile_id
  `)) as unknown as { rows: { rivalry_id: string; profile_id: string; name: string; piece: string; wins: number; races: number }[] };
  return rs.map((r) => {
    const mine = stats.rows.filter((x) => x.rivalry_id === r.id);
    return {
      code: r.code,
      name: r.name,
      lastPlayedAt: r.lastPlayedAt.toISOString(),
      races: Math.max(0, ...mine.map((x) => x.races)),
      wins: mine.map((x) => ({ name: x.name, piece: x.piece, wins: x.wins })).sort((a, b) => b.wins - a.wins),
    };
  });
}
