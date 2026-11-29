/** Matchup statistics, worked out on the phone so "today" and "yesterday" use its own time zone. */

export type StatsRace = {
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

export type StatsMember = { profileId: string; name: string; piece: string };

export type MemberStats = StatsMember & {
  wins: number;
  races: number;
  winRate: number;
  longestStreak: number;
  bestTotalMs: number | null;
  fewestTries: number | null;
  fastestHurdleMs: number | null;
  avgTries: number;
  avgTotalMs: number;
  solveRate: number;
  perfectRaces: number;
};

export type DayStats = { key: string; label: string; races: number; wins: Record<string, number>; draws: number };

export type MatchupStats = {
  races: number;
  draws: number;
  members: MemberStats[];
  /** Who's on a winning run right now (outright wins in a row, newest first). */
  streak: { profileId: string; count: number } | null;
  /** Newest first: the winner's profile id, or null for a draw. */
  form: (string | null)[];
  days: DayStats[];
  byMode: { scoring: string; races: number; wins: Record<string, number> }[];
  lastPlayedAt: string | null;
  /** The single fastest hurdle and best race ever in this matchup. */
  records: {
    fastestHurdle: { profileId: string; ms: number; gameCode: string } | null;
    bestRace: { profileId: string; totalMs: number; gameCode: string } | null;
    fewestTries: { profileId: string; tries: number; gameCode: string } | null;
  };
};

/** Outright winner of a race (null when first place is shared). */
export function winnerOf(race: StatsRace): string | null {
  const firsts = race.results.filter((r) => r.place === 1);
  return firsts.length === 1 ? firsts[0].profileId : null;
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayLabel(d: Date, now: Date): string {
  const k = dayKey(d);
  if (k === dayKey(now)) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (k === dayKey(y)) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

/**
 * @param races newest first
 * @param dayCount how many recent days (including today) to break down
 */
export function computeStats(members: StatsMember[], races: StatsRace[], now = new Date(), dayCount = 7): MatchupStats {
  const ids = members.map((m) => m.profileId);
  const form = races.map(winnerOf);
  const draws = form.filter((w) => w === null).length;

  let streak: MatchupStats["streak"] = null;
  if (form[0]) {
    let n = 0;
    while (n < form.length && form[n] === form[0]) n++;
    streak = { profileId: form[0], count: n };
  }

  const longest: Record<string, number> = {};
  let run = 0;
  let who: string | null = null;
  for (const w of [...form].reverse()) {
    if (w && w === who) run++;
    else {
      who = w;
      run = w ? 1 : 0;
    }
    if (w) longest[w] = Math.max(longest[w] ?? 0, run);
  }

  const memberStats: MemberStats[] = members.map((m) => {
    const mine = races.map((r) => r.results.find((x) => x.profileId === m.profileId)).filter((x): x is StatsRace["results"][number] => Boolean(x));
    const wins = form.filter((w) => w === m.profileId).length;
    const hurdlesPlayed = mine.length * 5;
    const solved = mine.reduce((a, r) => a + r.solved, 0);
    const best = (xs: number[]) => (xs.length ? Math.min(...xs) : null);
    return {
      ...m,
      wins,
      races: mine.length,
      winRate: mine.length ? wins / mine.length : 0,
      longestStreak: longest[m.profileId] ?? 0,
      bestTotalMs: best(mine.filter((r) => r.missed === 0).map((r) => r.totalMs)),
      fewestTries: best(mine.map((r) => r.tries)),
      fastestHurdleMs: best(mine.map((r) => r.bestHurdleMs).filter((x): x is number => x !== null)),
      avgTries: mine.length ? mine.reduce((a, r) => a + r.tries, 0) / mine.length : 0,
      avgTotalMs: mine.length ? mine.reduce((a, r) => a + r.totalMs, 0) / mine.length : 0,
      solveRate: hurdlesPlayed ? solved / hurdlesPlayed : 0,
      perfectRaces: mine.filter((r) => r.solved === 5 && r.missed === 0).length,
    };
  });

  // Last N days, today first.
  const days: DayStats[] = [];
  for (let i = 0; i < dayCount; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    days.push({ key: dayKey(d), label: dayLabel(d, now), races: 0, wins: Object.fromEntries(ids.map((id) => [id, 0])), draws: 0 });
  }
  for (const r of races) {
    const day = days.find((d) => d.key === dayKey(new Date(r.finishedAt)));
    if (!day) continue;
    day.races++;
    const w = winnerOf(r);
    if (w) day.wins[w] = (day.wins[w] ?? 0) + 1;
    else day.draws++;
  }

  const modes = new Map<string, { scoring: string; races: number; wins: Record<string, number> }>();
  for (const r of races) {
    const m = modes.get(r.scoring) ?? { scoring: r.scoring, races: 0, wins: Object.fromEntries(ids.map((id) => [id, 0])) };
    m.races++;
    const w = winnerOf(r);
    if (w) m.wins[w] = (m.wins[w] ?? 0) + 1;
    modes.set(r.scoring, m);
  }

  let fastestHurdle: MatchupStats["records"]["fastestHurdle"] = null;
  let bestRace: MatchupStats["records"]["bestRace"] = null;
  let fewestTries: MatchupStats["records"]["fewestTries"] = null;
  for (const r of races) {
    for (const x of r.results) {
      if (x.bestHurdleMs !== null && (!fastestHurdle || x.bestHurdleMs < fastestHurdle.ms)) fastestHurdle = { profileId: x.profileId, ms: x.bestHurdleMs, gameCode: r.gameCode };
      if (x.missed === 0 && (!bestRace || x.totalMs < bestRace.totalMs)) bestRace = { profileId: x.profileId, totalMs: x.totalMs, gameCode: r.gameCode };
      if (!fewestTries || x.tries < fewestTries.tries) fewestTries = { profileId: x.profileId, tries: x.tries, gameCode: r.gameCode };
    }
  }

  return {
    races: races.length,
    draws,
    members: memberStats.sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name)),
    streak,
    form,
    days,
    byMode: [...modes.values()],
    lastPlayedAt: races[0]?.finishedAt ?? null,
    records: { fastestHurdle, bestRace, fewestTries },
  };
}

/** "Sarah leads 7–5", "All square at 4–4", "John leads 3–2–1"… */
export function headline(stats: MatchupStats): string {
  const [a, b] = stats.members;
  if (!a || stats.races === 0) return "No races yet";
  const score = stats.members.map((m) => m.wins).join("–");
  if (!b || a.wins > b.wins) return `${a.name} leads ${score}`;
  return `All square at ${score}`;
}

export function ago(iso: string, now = new Date()): string {
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 2) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? "" : "s"} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
