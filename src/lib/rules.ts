/** Pure game rules shared by the server, the phones and the tests. */

export const HURDLE_COUNT = 5;
export const ROWS = 6;
export const WORD_LENGTH = 5;
/** Countdown before the race starts (everyone starts at the same server time). */
export const COUNTDOWN_MS = 5000;
/** Countdown before each later hurdle, once everyone has finished the one before (not timed). */
export const NEXT_HURDLE_COUNTDOWN_MS = 5000;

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
  /** Hurdle time + penalties for finished hurdles. */
  totalMs: number;
  finished: boolean;
};

export function summarize(
  id: string,
  name: string,
  hurdles: HurdleResult[],
  penaltyMs: number,
): RacerSummary {
  let done = 0;
  let missed = 0;
  let attempts = 0;
  let total = 0;
  for (const h of hurdles) {
    if (h.status === "SOLVED" || h.status === "MISSED") {
      done++;
      attempts += h.attempts;
      total += h.ms ?? 0;
      if (h.status === "MISSED") {
        missed++;
        total += penaltyMs;
      }
    }
  }
  return { id, name, hurdlesDone: done, missed, attempts, totalMs: total, finished: done === HURDLE_COUNT };
}

/**
 * Finished racers first by total time, then fewer attempts, then name. Unfinished racers after,
 * by hurdles done (more is better), then time so far. Ties on time and attempts share a place.
 */
export function rank<T extends RacerSummary>(racers: T[]): (T & { place: number })[] {
  const sorted = [...racers].sort(
    (a, b) =>
      Number(b.finished) - Number(a.finished) ||
      b.hurdlesDone - a.hurdlesDone ||
      a.totalMs - b.totalMs ||
      a.attempts - b.attempts ||
      a.name.localeCompare(b.name),
  );
  const out: (T & { place: number })[] = [];
  sorted.forEach((r, i) => {
    const prev = out[i - 1];
    const tie =
      prev &&
      prev.finished === r.finished &&
      prev.hurdlesDone === r.hurdlesDone &&
      prev.totalMs === r.totalMs &&
      prev.attempts === r.attempts;
    out.push({ ...r, place: tie ? prev.place : i + 1 });
  });
  return out;
}

export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const tenths = Math.floor((Math.max(0, ms) % 1000) / 100);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s}.${tenths}s`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
