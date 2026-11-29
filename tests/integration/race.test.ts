import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { games, hurdles, players } from "@/db/schema";
import { checkIn, closeRace, createGame, endHurdle, endRace, findGame, giveUp, joinGame, pauseRace, proceedNow, resumeRace, setReady, startRace, submitGuess } from "@/server/engine";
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

/** Everyone taps Ready if a ready check is waiting (tests that check the ready step call checkIn themselves). */
async function readyAll(gameId: string) {
  const [g] = await db.select().from(games).where(eq(games.id, gameId));
  if (!g.readyFor) return;
  const ps = await db.select().from(players).where(eq(players.gameId, gameId));
  for (const p of ps) if (p.racing) await checkIn(db, gameId, p.id);
  await openNow();
}

async function guess(gameId: string, playerId: string, idx: number, word: string, autoReady = true) {
  const [h] = await db.select().from(hurdles).where(sql`${hurdles.playerId} = ${playerId} and ${hurdles.idx} = ${idx}`);
  const n = (await db.execute(sql`select count(*)::int as n from guesses where hurdle_id = ${h.id}`)) as unknown as { rows: { n: number }[] };
  const r = await submitGuess(db, gameId, playerId, { idx, row: n.rows[0].n, word });
  await openNow();
  if (autoReady) await readyAll(gameId);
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
    await guess(game.id, bob.id, 0, "crane", false);
    // Everyone's done: a ready check, and hurdle 2 waits until both tap Ready.
    let g = await findGame(db, game.code);
    expect(g.readyFor).toBe("NEXT");
    expect(g.currentHurdle).toBe(0);
    await checkIn(db, game.id, ann.id);
    expect((await findGame(db, game.code)).currentHurdle).toBe(0);
    await checkIn(db, game.id, bob.id);
    g = await findGame(db, game.code);
    expect(g.currentHurdle).toBe(1);
    expect(g.readyFor).toBeNull();
    await openNow();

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
    await readyAll(game.id);
    const g = await findGame(db, game.code);
    expect(g.currentHurdle).toBe(1);
    const st = await buildState(db, g, "display", null);
    const by = (n: string) => st.racers.find((r) => r.name === n)!;
    expect(by("Ann").hurdles[0].status).toBe("SOLVED");
    expect(by("Bob").hurdles[0]).toMatchObject({ status: "MISSED", attempts: 7 });
    expect(by("Cy").hurdles[0].status).toBe("MISSED");
    expect(by("Cy").totalMs).toBeGreaterThanOrEqual(60000);
    // Ending the final hurdle ends the race.
    for (let i = 0; i < 3; i++) {
      await openNow();
      await endHurdle(db, game.id);
      await readyAll(game.id);
    }
    await openNow();
    await endHurdle(db, game.id);
    expect((await findGame(db, game.code)).phase).toBe("FINISHED");
  });

  it("pause stops the clock and refuses guesses; play continues once everyone is ready", async () => {
    const { game, ps } = await setup();
    await pauseRace(db, game.id);
    await expect(submitGuess(db, game.id, ps[0].id, { idx: 0, row: 0, word: "slate" })).rejects.toMatchObject({ code: "PAUSED" });
    // A long pause (simulate 5 minutes).
    await db.update(games).set({ pausedAt: sql`now() - interval '5 minutes'` }).where(eq(games.id, game.id));
    await resumeRace(db, game.id);
    await checkIn(db, game.id, ps[0].id);
    expect((await findGame(db, game.code)).pausedAt).not.toBeNull(); // still waiting for Bob
    await checkIn(db, game.id, ps[1].id);
    expect((await findGame(db, game.code)).pausedAt).toBeNull();
    // Countdown, then play on; the 5-minute pause isn't counted.
    await expect(submitGuess(db, game.id, ps[0].id, { idx: 0, row: 0, word: "crane" })).rejects.toMatchObject({ code: "NOT_OPEN" });
    await openNow();
    await guess(game.id, ps[0].id, 0, "crane");
    const st = await buildState(db, await findGame(db, game.code), "display", null);
    expect(st.racers.find((r) => r.id === ps[0].id)!.hurdles[0].ms!).toBeLessThan(60_000);
  });

  it("host can start the next hurdle without waiting for everyone to tap Ready", async () => {
    const { game, ps } = await setup();
    for (const p of ps) await guess(game.id, p.id, 0, "crane", false);
    await checkIn(db, game.id, ps[0].id);
    await proceedNow(db, game.id);
    expect((await findGame(db, game.code)).currentHurdle).toBe(1);
  });

  it("scoring by tries ranks fewer tries first", async () => {
    const game = await createGame(db, { title: "T", penaltySeconds: 60, words: WORDS, scoring: "tries" });
    const ids: string[] = [];
    for (const name of ["Quick", "Careful"]) {
      const { player } = await joinGame(db, await findGame(db, game.code), { name, piece: "fox" }, null);
      await setReady(db, await findGame(db, game.code), player, true);
      ids.push(player.id);
    }
    await startRace(db, game.id, { allowUnready: false });
    await openNow();
    // Quick: 2 tries on hurdle 1. Careful: 1 try.
    await guess(game.id, ids[0], 0, "slate");
    await guess(game.id, ids[0], 0, "crane");
    await guess(game.id, ids[1], 0, "crane");
    const st = await buildState(db, await findGame(db, game.code), "display", null);
    expect(st.scoring).toBe("tries");
    expect(st.racers[0].name).toBe("Careful");
    expect(st.racers[0].score).toBe(1);
  });

  it("different words: each racer gets their own five, checked and revealed per racer", async () => {
    const game = await createGame(db, { title: "T", penaltySeconds: 60, sameWords: false, blankKey: false });
    expect(game.settings).toMatchObject({ sameWords: false, blankKey: false });
    const ids: string[] = [];
    for (const name of ["Ann", "Bob"]) {
      const { player } = await joinGame(db, await findGame(db, game.code), { name, piece: "fox" }, null);
      await setReady(db, await findGame(db, game.code), player, true);
      ids.push(player.id);
    }
    await startRace(db, game.id, { allowUnready: false });
    await openNow();
    const ps = await db.select().from(players).where(eq(players.gameId, game.id));
    const ann = ps.find((p) => p.id === ids[0])!;
    const bob = ps.find((p) => p.id === ids[1])!;
    expect(ann.words).toHaveLength(5);
    expect(bob.words).toHaveLength(5);
    expect(ann.words).not.toEqual(bob.words);
    // Each solves their own word.
    expect((await guess(game.id, ann.id, 0, ann.words![0], false)).status).toBe("SOLVED");
    expect((await guess(game.id, bob.id, 0, bob.words![0], false)).status).toBe("SOLVED");
    let st = await buildState(db, await findGame(db, game.code), "display", null);
    expect(st.sameWords).toBe(false);
    expect(st.blankKey).toBe(false);
    expect(st.roundWords[0]).toBeNull();
    expect(st.racers.find((r) => r.id === ann.id)!.hurdles[0].word).toBe(ann.words![0].toUpperCase());
    // Hurdle 2 starts with each racer's own previous word.
    await readyAll(game.id);
    st = await buildState(db, await findGame(db, game.code), "player", bob);
    expect(st.me!.hurdles[1].rows[0].word).toBe(bob.words![0].toUpperCase());
    // Bob's next word isn't in anything Ann can see yet.
    const annView = JSON.stringify(await buildState(db, await findGame(db, game.code), "player", ann));
    if (!ann.words!.includes(bob.words![1])) expect(annView).not.toContain(bob.words![1].toUpperCase());
  });

  it("typed words can't be combined with different words per player", async () => {
    await expect(createGame(db, { title: "T", penaltySeconds: 0, words: WORDS, sameWords: false })).rejects.toThrow(/same for everyone/);
  });

  it("giving up counts the hurdle as missed and the round moves on when everyone's done", async () => {
    const { game, ps } = await setup();
    await guess(game.id, ps[0].id, 0, "crane", false);
    await guess(game.id, ps[1].id, 0, "slate", false);
    const r = await giveUp(db, game.id, ps[1].id, 0);
    expect(r.answer).toBe("crane");
    const g = await findGame(db, game.code);
    expect(g.readyFor).toBe("NEXT");
    const st = await buildState(db, g, "display", null);
    const bob = st.racers.find((x) => x.id === ps[1].id)!;
    expect(bob.hurdles[0]).toMatchObject({ status: "MISSED", attempts: 7 });
    expect(bob.totalMs).toBeGreaterThanOrEqual(60000);
    // Giving up twice is harmless.
    await giveUp(db, game.id, ps[1].id, 0);
  });

  it("closing a race: cancelled in the lobby, ended mid-race; closing twice is harmless", async () => {
    const lobby = await createGame(db, { title: "L", penaltySeconds: 60 });
    await joinGame(db, await findGame(db, lobby.code), { name: "Ann", piece: "fox" }, null);
    await closeRace(db, lobby.id);
    const closed = await findGame(db, lobby.code);
    expect(closed.phase).toBe("CANCELLED");
    await expect(joinGame(db, closed, { name: "Late", piece: "cat" }, null)).rejects.toMatchObject({ code: "GAME_CLOSED" });
    await closeRace(db, lobby.id);
    expect((await findGame(db, lobby.code)).phase).toBe("CANCELLED");

    const { game } = await setup();
    await closeRace(db, game.id);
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
    await readyAll(game.id);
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
