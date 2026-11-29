import { describe, expect, it } from "vitest";
import { computeStats, headline, winnerOf, type StatsRace } from "@/lib/matchupStats";

const J = { profileId: "j", name: "John", piece: "fox" };
const S = { profileId: "s", name: "Sarah", piece: "owl" };

function race(when: string, winner: "j" | "s" | "draw", extra: Partial<StatsRace["results"][number]> = {}, scoring = "time"): StatsRace {
  const res = (p: typeof J, place: number) => ({
    profileId: p.profileId,
    name: p.name,
    piece: p.piece,
    place,
    score: place * 1000,
    totalMs: 60000 + place * 1000,
    tries: 10 + place,
    solved: 5,
    missed: 0,
    bestHurdleMs: 5000 + place * 100,
    ...extra,
  });
  return {
    gameCode: when,
    finishedAt: when,
    scoring,
    results: winner === "draw" ? [res(J, 1), res(S, 1)] : winner === "j" ? [res(J, 1), res(S, 2)] : [res(J, 2), res(S, 1)],
  };
}

describe("matchup stats", () => {
  const now = new Date(2026, 10, 29, 20, 0, 0); // Sun 29 Nov 2026, 8pm local
  const iso = (d: number, h = 19) => new Date(2026, 10, d, h, 0, 0).toISOString();
  // Newest first: Sarah, Sarah, Sarah today; draw yesterday; John ×2 two days ago.
  const races = [race(iso(29, 19), "s"), race(iso(29, 18), "s"), race(iso(29, 17), "s"), race(iso(28), "draw"), race(iso(27, 12), "j"), race(iso(27, 11), "j", {}, "tries")];
  const st = computeStats([J, S], races, now);

  it("counts wins and draws", () => {
    expect(st.races).toBe(6);
    expect(st.draws).toBe(1);
    expect(st.members[0]).toMatchObject({ name: "Sarah", wins: 3 });
    expect(st.members[1]).toMatchObject({ name: "John", wins: 2 });
    expect(headline(st)).toBe("Sarah leads 3–2");
    expect(winnerOf(races[3])).toBeNull();
  });
  it("finds the current and longest streaks", () => {
    expect(st.streak).toEqual({ profileId: "s", count: 3 });
    expect(st.members.find((m) => m.profileId === "j")!.longestStreak).toBe(2);
    expect(st.form).toEqual(["s", "s", "s", null, "j", "j"]);
  });
  it("breaks results down by day in local time", () => {
    expect(st.days[0]).toMatchObject({ label: "Today", races: 3, wins: { s: 3, j: 0 } });
    expect(st.days[1]).toMatchObject({ label: "Yesterday", races: 1, draws: 1 });
    expect(st.days[2]).toMatchObject({ races: 2, wins: { j: 2 } });
    expect(st.days).toHaveLength(7);
  });
  it("splits wins by scoring mode and keeps records", () => {
    expect(st.byMode.find((m) => m.scoring === "tries")).toMatchObject({ races: 1, wins: { j: 1 } });
    expect(st.records.fastestHurdle!.ms).toBe(5100);
    expect(st.records.fewestTries!.tries).toBe(11);
  });
  it("handles no races", () => {
    const empty = computeStats([J, S], [], now);
    expect(headline(empty)).toBe("No races yet");
    expect(empty.streak).toBeNull();
  });
});
