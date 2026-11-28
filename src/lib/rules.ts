/** Pure game rules shared by the server, the phones and the tests. */

export const HURDLE_COUNT = 5;
export const ROWS = 6;
export const WORD_LENGTH = 5;
/** Countdown before the race starts (everyone starts at the same server time). */
export const COUNTDOWN_MS = 5000;
/** Countdown before each later hurdle once everyone is ready, and after a pause (not timed). */
export const NEXT_HURDLE_COUNTDOWN_MS = 3000;

export type Scoring = "time" | "tries" | "triesTime";
export type ScoringRules = { scoring: Scoring; secondsPerTry: number; penaltySeconds: number };

export const SCORING_LABEL: Record<Scoring, string> = {
  time: "Fastest time",
  tries: "Fewest tries",
  triesTime: "Tries + time",
};

/** G = right spot, Y = in the word elsewhere, B = not in the word (or no more copies). */
export type Mark = "G" | "Y" | "B";

export function scoreGuess(guess: string, answer: string): string {
  const g = guess.toLowerCase();
  const a = answer.toLowerCase();
  const out: Mark[] = Array(WORD_LENGTH).fill("B");
  const left = new Map<string, number>();
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (g[i] === a[i]) out[i] = "G";
    else left.set(a[i], (left.get(a[i]) ?? 0) + 1);
  }
  for (let i = 0; i < WORD_LENGTH; i++) {
    if (out[i] === "G") continue;
    const n = left.get(g[i]) ?? 0;
    if (n > 0) {
      out[i] = "Y";
      left.set(g[i], n - 1);
    }
  }
  return out.join("");
}

export const SOLVED = "GGGGG";

/**
 * Rows filled in for you at the start of a hurdle: hurdles 2-4 start with the previous answer,
 * the final hurdle starts with all four earlier answers.
 */
export function prefilledWords(hurdleIndex: number, answers: readonly string[]): string[] {
  if (hurdleIndex <= 0) return [];
  if (hurdleIndex === HURDLE_COUNT - 1) return answers.slice(0, HURDLE_COUNT - 1);
  return [answers[hurdleIndex - 1]];
}

export function typedRowsAllowed(hurdleIndex: number): number {
  if (hurdleIndex <= 0) return ROWS;
  if (hurdleIndex === HURDLE_COUNT - 1) return ROWS - (HURDLE_COUNT - 1);
  return ROWS - 1;
}

/** Attempts recorded for a missed hurdle: one more than the rows you could type. */
export function missedAttempts(hurdleIndex: number): number {
  return typedRowsAllowed(hurdleIndex) + 1;
}

export type HurdleResult = {
  index: number;
  status: "PENDING" | "ACTIVE" | "SOLVED" | "MISSED";
  attempts: number; // typed guesses so far (or missedAttempts when missed)
  ms: number | null; // time taken once finished
};

export type RacerSummary = {
  id: string;
  name: string;
  hurdlesDone: number;
  missed: number;
  attempts: number;
  /** Hurdle times + miss penalties for finished hurdles. */
  totalMs: number;
  /** What the race is decided on (lower is better): ms for time modes, tries for "tries". */
  score: number;
  finished: boolean;
};

/** Primary score for one result (lower wins). Time modes are in ms; "tries" is a try count. */
export function scoreFor(rules: ScoringRules, ms: number, attempts: number, missed: number): number {
  const timeMs = ms + missed * rules.penaltySeconds * 1000;
  if (rules.scoring === "tries") return attempts;
  if (rules.scoring === "triesTime") return timeMs + attempts * rules.secondsPerTry * 1000;
  return timeMs;
}

export function summarize(id: string, name: string, hurdles: HurdleResult[], rules: ScoringRules): RacerSummary {
  let done = 0;
  let missed = 0;
  let attempts = 0;
  let ms = 0;
  for (const h of hurdles) {
    if (h.status === "SOLVED" || h.status === "MISSED") {
      done++;
      attempts += h.attempts;
      ms += h.ms ?? 0;
      if (h.status === "MISSED") missed++;
    }
  }
  const totalMs = ms + missed * rules.penaltySeconds * 1000;
  return {
    id,
    name,
    hurdlesDone: done,
    missed,
    attempts,
    totalMs,
    score: scoreFor(rules, ms, attempts, missed),
    finished: done === HURDLE_COUNT,
  };
}

/**
 * Finished racers first, then by hurdles done (more is better), then by score (lower is better).
 * Ties on score break on tries (time modes) or time ("tries"); exact ties share a place.
 */
export function rank<T extends RacerSummary>(racers: T[]): (T & { place: number })[] {
  const tieBreak = (r: T) => (r.score === r.attempts ? r.totalMs : r.attempts);
  const sorted = [...racers].sort(
    (a, b) =>
      Number(b.finished) - Number(a.finished) ||
      b.hurdlesDone - a.hurdlesDone ||
      a.score - b.score ||
      tieBreak(a) - tieBreak(b) ||
      a.name.localeCompare(b.name),
  );
  const out: (T & { place: number })[] = [];
  sorted.forEach((r, i) => {
    const prev = out[i - 1];
    const tie =
      prev &&
      prev.finished === r.finished &&
      prev.hurdlesDone === r.hurdlesDone &&
      prev.score === r.score &&
      tieBreak(prev) === tieBreak(r);
    out.push({ ...r, place: tie ? prev.place : i + 1 });
  });
  return out;
}

/** Shows a score the way the scoring mode reads: "2:31.0" or "14 tries". */
export function formatScore(scoring: Scoring, score: number): string {
  return scoring === "tries" ? `${score} ${score === 1 ? "try" : "tries"}` : formatMs(score);
}

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const tenths = Math.floor((Math.max(0, ms) % 1000) / 100);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}.${tenths}` : `${s}.${tenths}s`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Places on a single hurdle using the same scoring (misses and unfinished last). */
export function roundPlaces(
  racers: { id: string; name: string; hurdles: { status: string; ms: number | null; attempts: number }[] }[],
  idx: number,
  rules: ScoringRules,
): Map<string, number> {
  const done = racers
    .map((r) => ({ r, h: r.hurdles[idx] }))
    .filter((x) => x.h && (x.h.status === "SOLVED" || x.h.status === "MISSED"))
    .map((x) => ({
      id: x.r.id,
      name: x.r.name,
      hurdlesDone: 1,
      missed: x.h.status === "MISSED" ? 1 : 0,
      attempts: x.h.attempts,
      totalMs: (x.h.ms ?? 0) + (x.h.status === "MISSED" ? rules.penaltySeconds * 1000 : 0),
      score: scoreFor(rules, x.h.ms ?? 0, x.h.attempts, x.h.status === "MISSED" ? 1 : 0),
      finished: true,
    }));
  return new Map(rank(done).map((r) => [r.id, r.place]));
}
