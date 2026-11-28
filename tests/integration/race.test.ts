import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { games, hurdles, players } from "@/db/schema";
import { createGame, endHurdle, endRace, findGame, joinGame, setReady, startRace, submitGuess } from "@/server/engine";
import { buildState } from "@/server/state";
import { closeTestDb, resetGames, testDb } from "../support/db";

let db: DB;
const WORDS = ["crane", "light", "proud", "storm", "beach"];

beforeAll(async () => {
  db = await testDb();
});
afterAll(closeTestDb);
beforeEach(async () => resetGames(db));

/** Opens every hurdle right away (skips the countdown and breaks) so tests don't wait. */
async function openNow() {
  await db.update(hurdles).set({ openedAt: sql`now() - interval '1 second'` }).where(sql`${hurdles.status} = 'ACTIVE'`);
  await db.update(games).set({ hurdleOpensAt: sql`now() - interval '1 second'` }).where(sql`true`);
}

async function setup(names = ["Ann", "Bob"]) {
  const game = await createGame(db, { title: "Test", penaltySeconds: 60, words: WORDS });
  const ps = [];
  for (const name of names) {
    const { player } = await joinGame(db, await findGame(db, game.code), { name, piece: "fox" }, null);
    await setReady(db, await findGame(db, game.code), player, true);
    ps.push(player);
  }
  await startRace(db, game.id, { allowUnready: false });
  await openNow();
  return { game: await findGame(db, game.code), ps };
}

async function guess(gameId: string, playerId: string, idx: number, word: string) {
  const [h] = await db.select().from(hurdles).where(sql`${hurdles.playerId} = ${playerId} and ${hurdles.idx} = ${idx}`);
  const n = (await db.execute(sql`select count(*)::int as n from guesses where hurdle_id = ${h.id}`)) as unknown as { rows: { n: number }[] };
  const r = await submitGuess(db, gameId, playerId, { idx, row: n.rows[0].n, word });
  await openNow();
  return r;
}

describe("a race", () => {
  it("rejects custom words that aren't valid", async () => {
    await expect(createGame(db, { title: "x", penaltySeconds: 0, words: ["crane", "light", "proud", "storm", "zzzzz"] })).rejects.toThrow(/word list/);
  });

  it("runs end to end: prefills, misses with penalty, ranking, and finishes when everyone is done", async () => {
    const { game, ps } = await setup();
    const [ann, bob] = ps;

    // Hurdle 1: Ann in two, Bob in one.
    expect((await guess(game.id, ann.id, 0, "slate")).status).toBe("ACTIVE");
    const a1 = await guess(game.id, ann.id, 0, "crane");
    expect(a1).toMatchObject({ status: "SOLVED", answer: "crane", pattern: "GGGGG" });
    // Ann is done, but hurdle 2 waits for Bob.
    await expect(submitGuess(db, game.id, ann.id, { idx: 1, row: 1, word: "light" })).rejects.toMatchObject({ code: "NOT_OPEN" });
    expect((await findGame(db, game.code)).currentHurdle).toBe(0);
    await guess(game.id, bob.id, 0, "crane");
    expect((await findGame(db, game.code)).currentHurdle).toBe(1);

    // Hurdle 2 starts with CRANE already in row 1, for both.
    let st = await buildState(db, game, "player", ann);
    expect(st.me!.hurdles[1].rows).toEqual([{ word: "CRANE", pattern: "BBBBB", prefilled: true }]);
    expect(st.me!.hurdles[1].answer).toBeNull(); // not revealed while active
    expect(st.words).toBeNull();

    // Ann solves; Bob misses hurdle 2 (5 typed rows), sees the word and the round moves on.
    await guess(game.id, ann.id, 1, "light");
    for (const w of ["slate", "pious", "dumpy", "frock", "bawdy"]) await guess(game.id, bob.id, 1, w);
    st = await buildState(db, game, "player", bob);
    expect(st.me!.hurdles[1]).toMatchObject({ status: "MISSED", attempts: 6, answer: "LIGHT" });
    expect((await findGame(db, game.code)).currentHurdle).toBe(2);

    for (const i of [2, 3]) {
      await guess(game.id, ann.id, i, WORDS[i]);
      await guess(game.id, bob.id, i, WORDS[i]);
    }
    // Final hurdle had 4 prefilled rows.
    await guess(game.id, ann.id, 4, "beach");
    const [annNow] = await db.select().from(players).where(eq(players.id, ann.id));
    st = await buildState(db, game, "player", annNow);
    expect(st.me!.hurdles[4].rows.filter((r) => r.prefilled)).toHaveLength(4);
    expect(st.me!.finishedAt).not.toBeNull();
    expect((await findGame(db, game.code)).phase).toBe("RACING"); // Bob still going

    // Others see colours only.
    const disp = await buildState(db, game, "display", null);
    expect(JSON.stringify(disp)).not.toMatch(/beach/i);
    expect(disp.me).toBeUndefined();

    await guess(game.id, bob.id, 4, "beach");
    const done = await findGame(db, game.code);
    expect(done.phase).toBe("FINISHED");
    st = await buildState(db, done, "display", null);
    expect(st.words).toEqual(WORDS.map((w) => w.toUpperCase()));
    const bobDto = st.racers.find((r) => r.id === bob.id)!;
    expect(bobDto.missed).toBe(1);
    expect(bobDto.totalMs).toBeGreaterThanOrEqual(60000);
    expect(st.racers[0].id).toBe(ann.id);
    expect(st.racers[0].place).toBe(1);
  });

  it("host can end a hurdle for someone who's stuck: they miss it and everyone moves on", async () => {
    const { game, ps } = await setup(["Ann", "Bob", "Cy"]);
    await guess(game.id, ps[0].id, 0, "crane");
    await guess(game.id, ps[1].id, 0, "slate"); // Bob still going, Cy hasn't guessed
    await endHurdle(db, game.id);
    const g = await findGame(db, game.code);
    expect(g.currentHurdle).toBe(1);
    const st = await buildState(db, g, "display", null);
    const by = (n: string) => st.racers.find((r) => r.name === n)!;
    expect(by("Ann").hurdles[0].status).toBe("SOLVED");
    expect(by("Bob").hurdles[0]).toMatchObject({ status: "MISSED", attempts: 7 });
    expect(by("Cy").hurdles[0].status).toBe("MISSED");
    expect(by("Cy").totalMs).toBeGreaterThanOrEqual(60000);
    // Ending the final hurdle ends the race.
    for (const i of [1, 2, 3]) {
      await openNow();
      await endHurdle(db, game.id);
    }
    await openNow();
    await endHurdle(db, game.id);
    expect((await findGame(db, game.code)).phase).toBe("FINISHED");
  });

  it("rejects non-words, wrong rows, double submits and guesses during a break", async () => {
    const { game, ps } = await setup(["Solo"]);
    const me = ps[0];
    await expect(submitGuess(db, game.id, me.id, { idx: 0, row: 0, word: "qzxjk" })).rejects.toMatchObject({ code: "NOT_A_WORD" });
    const first = await submitGuess(db, game.id, me.id, { idx: 0, row: 0, word: "slate" });
    // Same row again (double tap) returns the stored result instead of a second row.
    expect(await submitGuess(db, game.id, me.id, { idx: 0, row: 0, word: "slate" })).toEqual(first);
    await expect(submitGuess(db, game.id, me.id, { idx: 0, row: 3, word: "crane" })).rejects.toMatchObject({ code: "CONFLICT" });
    await submitGuess(db, game.id, me.id, { idx: 0, row: 1, word: "crane" });
    // Next hurdle is in its countdown.
    await expect(submitGuess(db, game.id, me.id, { idx: 1, row: 1, word: "light" })).rejects.toMatchObject({ code: "NOT_OPEN" });
  });

  it("concurrent guesses for the same row only add one row", async () => {
    const { game, ps } = await setup(["Solo"]);
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => submitGuess(db, game.id, ps[0].id, { idx: 0, row: 0, word: "slate" })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(6);
    const n = (await db.execute(sql`select count(*)::int as n from guesses`)) as unknown as { rows: { n: number }[] };
    expect(n.rows[0].n).toBe(1);
  });

  it("two players finishing at the same moment still ends the race", async () => {
    const { game, ps } = await setup();
    for (let i = 0; i < 4; i++) for (const p of ps) await guess(game.id, p.id, i, WORDS[i]);
    await Promise.all(ps.map((p) => submitGuess(db, game.id, p.id, { idx: 4, row: 4, word: "beach" })));
    expect((await findGame(db, game.code)).phase).toBe("FINISHED");
  });

  it("lobby rules: names unique, unready players block start unless allowed, no joining after start", async () => {
    const game = await createGame(db, { title: "T", penaltySeconds: 30 });
    const g = await findGame(db, game.code);
    const { player: a } = await joinGame(db, g, { name: "Rosie", piece: "fox" }, null);
    await expect(joinGame(db, g, { name: "rosie ", piece: "cat" }, null)).rejects.toMatchObject({ code: "NAME_TAKEN" });
    await joinGame(db, g, { name: "Max", piece: "cat" }, null);
    await expect(startRace(db, g.id, { allowUnready: false })).rejects.toMatchObject({ code: "NOT_ENOUGH_PLAYERS" });
    await setReady(db, g, a, true);
    await expect(startRace(db, g.id, { allowUnready: false })).rejects.toMatchObject({ code: "UNREADY_PLAYERS" });
    await startRace(db, g.id, { allowUnready: true });
    const racing = await db.select().from(players).where(eq(players.gameId, g.id));
    expect(racing.find((p) => p.displayName === "Max")!.racing).toBe(false);
    await expect(joinGame(db, await findGame(db, g.code), { name: "Late", piece: "dog" }, null)).rejects.toMatchObject({ code: "GAME_CLOSED" });
    // Rejoin on the same phone is fine.
    expect((await joinGame(db, await findGame(db, g.code), { name: "Rosie", piece: "fox" }, a)).player.id).toBe(a.id);
    await endRace(db, g.id);
    const [row] = await db.select().from(games).where(eq(games.id, g.id));
    expect(row.phase).toBe("FINISHED");
  });
});
