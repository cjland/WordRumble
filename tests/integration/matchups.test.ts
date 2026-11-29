import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { games, hurdles, players, profiles, raceResults, rivalries } from "@/db/schema";
import { checkIn, createGame, createRematch, endRace, findGame, joinGame, linkProfile, setReady, startRace, submitGuess, wordsFor } from "@/server/engine";
import { listMatchups, matchupData } from "@/server/matchups";
import { closeTestDb, resetGames, testDb } from "../support/db";

let db: DB;
beforeAll(async () => {
  db = await testDb();
});
afterAll(closeTestDb);
beforeEach(async () => resetGames(db));

async function openNow() {
  await db.update(hurdles).set({ openedAt: sql`now() - interval '1 second'` }).where(sql`${hurdles.status} = 'ACTIVE'`);
  await db.update(games).set({ hurdleOpensAt: sql`now() - interval '1 second'` }).where(sql`true`);
}

async function profile(name: string) {
  const [p] = await db.insert(profiles).values({ tokenHash: `tok-${name}-${Math.random()}`, name, piece: "fox" }).returning();
  return p;
}

/** Plays a whole race; `slow` racers make one wrong guess per hurdle so `fast` wins. */
async function race(gameCode: string, people: { profileId: string; name: string }[], winner: string) {
  let game = await findGame(db, gameCode);
  const ids: string[] = [];
  for (const who of people) {
    const { player } = await joinGame(db, game, { name: who.name, piece: "fox" }, null);
    await linkProfile(db, player.id, who.profileId);
    await setReady(db, await findGame(db, gameCode), player, true);
    ids.push(player.id);
  }
  await startRace(db, game.id, { allowUnready: false });
  await openNow();
  for (let idx = 0; idx < 5; idx++) {
    for (const [i, id] of ids.entries()) {
      game = await findGame(db, gameCode);
      const [p] = await db.select().from(players).where(eq(players.id, id));
      const words = wordsFor(game, p);
      const n = (await db.execute(sql`select count(*)::int as n from guesses g join hurdles h on h.id = g.hurdle_id where h.player_id = ${id} and h.idx = ${idx}`)) as unknown as { rows: { n: number }[] };
      let row = n.rows[0].n;
      if (people[i].name !== winner) {
        const wrong = words[idx] === "crane" ? "slate" : "crane";
        await submitGuess(db, game.id, id, { idx, row: row++, word: wrong });
      }
      await submitGuess(db, game.id, id, { idx, row, word: words[idx] });
    }
    game = await findGame(db, gameCode);
    if (game.readyFor) for (const id of ids) await checkIn(db, game.id, id);
    await openNow();
  }
  return findGame(db, gameCode);
}

describe("matchups", () => {
  it("the same pair lands in one matchup; results are saved; rematches stay in it and avoid old words", async () => {
    const john = await profile("John");
    const sarah = await profile("Sarah");
    const people = [
      { profileId: john.id, name: "John" },
      { profileId: sarah.id, name: "Sarah" },
    ];
    const g1 = await createGame(db, { title: "T", penaltySeconds: 60, scoring: "tries" });
    const done1 = await race(g1.code, people, "John");
    expect(done1.phase).toBe("FINISHED");
    expect(done1.rivalryId).not.toBeNull();
    const [r] = await db.select().from(rivalries);
    expect(r.name).toBe("John vs Sarah");
    expect(r.usedWords.sort()).toEqual([...done1.words].sort());

    // Rematch carries the matchup and avoids the words already played.
    const g2 = await createRematch(db, done1);
    expect(g2.rivalryId).toBe(r.id);
    expect(g2.words.some((w) => done1.words.includes(w))).toBe(false);
    await race(g2.code, people, "Sarah");

    // A brand-new race (not a rematch) between the same two still lands in the same matchup.
    const g3 = await createGame(db, { title: "T", penaltySeconds: 60, scoring: "tries" });
    await race(g3.code, [...people].reverse(), "Sarah");
    expect(await db.$count(rivalries)).toBe(1);
    const rows = await db.select().from(raceResults);
    expect(rows).toHaveLength(6);

    const data = await matchupData(db, r, john.id, true);
    expect(data.races).toHaveLength(3);
    expect(data.races[0].results.find((x) => x.name === "Sarah")!.place).toBe(1);
    expect(data.members.map((m) => m.name).sort()).toEqual(["John", "Sarah"]);
    const list = await listMatchups(db, john.id);
    expect(list[0]).toMatchObject({ name: "John vs Sarah", races: 3 });
    expect(list[0].wins[0]).toMatchObject({ name: "Sarah", wins: 2 });
  });

  it("a race the host ended early doesn't count, and a third person makes a different matchup", async () => {
    const a = await profile("A");
    const b = await profile("B");
    const c = await profile("C");
    const g1 = await createGame(db, { title: "T", penaltySeconds: 60 });
    const game = await findGame(db, g1.code);
    for (const who of [a, b]) {
      const { player } = await joinGame(db, game, { name: who.name, piece: "fox" }, null);
      await linkProfile(db, player.id, who.id);
      await setReady(db, await findGame(db, g1.code), player, true);
    }
    await startRace(db, game.id, { allowUnready: false });
    await endRace(db, game.id);
    expect(await db.$count(raceResults)).toBe(0);

    const g2 = await createGame(db, { title: "T", penaltySeconds: 60, scoring: "tries" });
    await race(g2.code, [
      { profileId: a.id, name: "A" },
      { profileId: b.id, name: "B" },
      { profileId: c.id, name: "C" },
    ], "C");
    const [r] = await db.select().from(rivalries);
    expect(r.name).toBe("A, B & C");
  });
});
