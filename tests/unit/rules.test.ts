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
    const a = summarize("a", "Ann", [done(10000), done(10000), done(10000), done(10000), done(10000, 2)], 60000);
    const b = summarize("b", "Bob", [done(5000), done(5000), done(5000), done(5000), done(5000, 3, "MISSED")], 60000);
    const c = summarize("c", "Cy", [done(10000), done(10000), done(10000), done(10000), done(10000, 1)], 60000);
    expect(b.totalMs).toBe(85000);
    expect(b.missed).toBe(1);
    const r = rank([a, b, c]);
    expect(r.map((x) => [x.id, x.place])).toEqual([["c", 1], ["a", 2], ["b", 3]]);
  });
  it("shares places on exact ties and puts unfinished racers last", () => {
    const h = [done(1000), done(1000), done(1000), done(1000), done(1000)];
    const a = summarize("a", "A", h, 0);
    const b = summarize("b", "B", h, 0);
    const c = summarize("c", "C", h.slice(0, 3), 0);
    const r = rank([c, b, a]);
    expect(r.map((x) => x.place)).toEqual([1, 1, 3]);
    expect(r[2].id).toBe("c");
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
  expect(formatMs(75000)).toBe("1:15");
  expect([1, 2, 3, 4, 11, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "22nd"]);
});
