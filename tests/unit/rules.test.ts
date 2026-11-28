import { describe, expect, it } from "vitest";
import { formatMs, missedAttempts, ordinal, prefilledWords, rank, scoreGuess, summarize, typedRowsAllowed } from "@/lib/rules";
import { VALID_WORDS } from "@/data/valid";
import { ANSWERS } from "@/data/answers";

describe("scoreGuess", () => {
  it("marks greens, yellows and grays", () => {
    expect(scoreGuess("point", "paint")).toBe("GBGGG");
    expect(scoreGuess("labor", "polar")).toBe("YYBYG");
  });
  it("handles repeated letters like the classic game", () => {
    expect(scoreGuess("speed", "abide")).toBe("BBYBY"); // only one E in the answer is yellow… plus D
    expect(scoreGuess("geese", "these")).toBe("BBGGG");
    expect(scoreGuess("allee", "apple")).toBe("GYBBG");
    expect(scoreGuess("eerie", "merry")).toBe("BGGBB");
  });
  it("is case-insensitive", () => expect(scoreGuess("CRANE", "crane")).toBe("GGGGG"));
});

describe("hurdle layout", () => {
  const words = ["aaaaa", "bbbbb", "ccccc", "ddddd", "eeeee"];
  it("prefills the previous answer, and all four on the final hurdle", () => {
    expect(prefilledWords(0, words)).toEqual([]);
    expect(prefilledWords(1, words)).toEqual(["aaaaa"]);
    expect(prefilledWords(3, words)).toEqual(["ccccc"]);
    expect(prefilledWords(4, words)).toEqual(["aaaaa", "bbbbb", "ccccc", "ddddd"]);
  });
  it("leaves 6, 5, 5, 5 and 2 rows to type", () => {
    expect([0, 1, 2, 3, 4].map(typedRowsAllowed)).toEqual([6, 5, 5, 5, 2]);
    expect(missedAttempts(0)).toBe(7);
    expect(missedAttempts(4)).toBe(3);
  });
});

describe("ranking", () => {
  const done = (ms: number, attempts = 3, status: "SOLVED" | "MISSED" = "SOLVED") => ({ index: 0, status, attempts, ms });
  it("adds the penalty for misses and ranks by time, then attempts", () => {
    const R = { scoring: "time" as const, secondsPerTry: 0, penaltySeconds: 60 };
    const a = summarize("a", "Ann", [done(10000), done(10000), done(10000), done(10000), done(10000, 2)], R);
    const b = summarize("b", "Bob", [done(5000), done(5000), done(5000), done(5000), done(5000, 3, "MISSED")], R);
    const c = summarize("c", "Cy", [done(10000), done(10000), done(10000), done(10000), done(10000, 1)], R);
    expect(b.totalMs).toBe(85000);
    expect(b.missed).toBe(1);
    const r = rank([a, b, c]);
    expect(r.map((x) => [x.id, x.place])).toEqual([["c", 1], ["a", 2], ["b", 3]]);
  });
  it("shares places on exact ties and puts unfinished racers last", () => {
    const h = [done(1000), done(1000), done(1000), done(1000), done(1000)];
    const R = { scoring: "time" as const, secondsPerTry: 0, penaltySeconds: 0 };
    const a = summarize("a", "A", h, R);
    const b = summarize("b", "B", h, R);
    const c = summarize("c", "C", h.slice(0, 3), R);
    const r = rank([c, b, a]);
    expect(r.map((x) => x.place)).toEqual([1, 1, 3]);
    expect(r[2].id).toBe("c");
  });
});

describe("scoring modes", () => {
  const h = (ms: number, attempts: number) => Array.from({ length: 5 }, (_, i) => ({ index: i, status: "SOLVED" as const, attempts, ms }));
  const fastManyTries = h(10000, 4); // 50s, 20 tries
  const slowFewTries = h(20000, 2); // 100s, 10 tries
  it("fastest time wins in time mode", () => {
    const R = { scoring: "time" as const, secondsPerTry: 0, penaltySeconds: 60 };
    expect(rank([summarize("s", "Slow", slowFewTries, R), summarize("f", "Fast", fastManyTries, R)])[0].id).toBe("f");
  });
  it("fewest tries wins in tries mode, time breaks a tie", () => {
    const R = { scoring: "tries" as const, secondsPerTry: 0, penaltySeconds: 60 };
    const r = rank([summarize("f", "Fast", fastManyTries, R), summarize("s", "Slow", slowFewTries, R), summarize("t", "Tie", h(19000, 2), R)]);
    expect(r.map((x) => x.id)).toEqual(["t", "s", "f"]);
    expect(r[0].score).toBe(10);
  });
  it("tries + time adds seconds per try", () => {
    const R = { scoring: "triesTime" as const, secondsPerTry: 10, penaltySeconds: 60 };
    // Fast: 50s + 20 tries × 10s = 250s; Slow: 100s + 10 × 10s = 200s
    const r = rank([summarize("f", "Fast", fastManyTries, R), summarize("s", "Slow", slowFewTries, R)]);
    expect(r[0].id).toBe("s");
    expect(r[0].score).toBe(200000);
  });
});

describe("word lists", () => {
  it("every answer is a valid guess, 5 lowercase letters, no duplicates", () => {
    const valid = new Set(VALID_WORDS);
    expect(ANSWERS.length).toBeGreaterThan(500);
    expect(new Set(ANSWERS).size).toBe(ANSWERS.length);
    for (const w of ANSWERS) {
      expect(w).toMatch(/^[a-z]{5}$/);
      expect(valid.has(w)).toBe(true);
    }
  });
});

it("formats times and places", () => {
  expect(formatMs(8400)).toBe("8.4s");
  expect(formatMs(75000)).toBe("1:15.0");
  expect([1, 2, 3, 4, 11, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "22nd"]);
});
