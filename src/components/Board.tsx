"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiClientError } from "@/lib/client/api";
import type { MyHurdleDTO, RowDTO } from "@/lib/dto";
import { HURDLE_COUNT, ROWS, SOLVED } from "@/lib/rules";
import { isValidWord } from "@/lib/words";
import { TileRow } from "./ui";

type GuessResponse = { idx: number; row: number; word: string; pattern: string; status: string; answer: string | null; finishedRace: boolean };

const KEYS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const RANK: Record<string, number> = { B: 1, Y: 2, G: 3 };

/** The playable grid + keyboard for the player's current hurdle. */
export function Board({
  code,
  hurdle,
  now,
  onChange,
  readOnly = false,
  paused = false,
  blankKey = true,
  penaltySeconds = 60,
}: {
  code: string;
  hurdle: MyHurdleDTO;
  now: number;
  onChange: () => void;
  /** Watching someone else's phone: no typing, new rows flip in as they arrive. */
  readOnly?: boolean;
  /** The host paused the game: no typing. */
  paused?: boolean;
  /** Show the BLANK key (and allow tapping squares / arrows to place letters). */
  blankKey?: boolean;
  /** Shown in the give-up question. */
  penaltySeconds?: number;
}) {
  // Five squares; null = empty. The BLANK key and tapping a square let you place letters anywhere.
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null, null, null]);
  const [cursor, setCursor] = useState(0);
  const [local, setLocal] = useState<Record<string, RowDTO>>({});
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [flipKey, setFlipKey] = useState<string | null>(null);
  const [won, setWon] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rows: RowDTO[] = useMemo(() => {
    const out = [...hurdle.rows];
    for (let r = out.length; r < ROWS; r++) {
      const l = local[`${hurdle.idx}:${r}`];
      if (!l) break;
      out.push(l);
    }
    return out;
  }, [hurdle.rows, hurdle.idx, local]);

  const typedCount = rows.filter((r) => !r.prefilled).length;
  const done = rows.some((r) => r.pattern === SOLVED) || typedCount >= hurdle.typedAllowed || hurdle.status !== "ACTIVE";
  const notOpen = hurdle.openedAt ? new Date(hurdle.openedAt).getTime() > now : true;
  const locked = readOnly || paused || busy || done || notOpen;

  // When watching, flip each new row in once as it shows up from the server.
  const newestKey = rows.length ? `${hurdle.idx}:${rows.length - 1}` : null;
  const [seenKey, setSeenKey] = useState<string | null>(null);
  useEffect(() => {
    if (!readOnly || !newestKey || newestKey === seenKey) return;
    const t = setTimeout(() => setSeenKey(newestKey), 1200);
    return () => clearTimeout(t);
  }, [readOnly, newestKey, seenKey]);
  const flipping = readOnly ? (newestKey !== seenKey ? newestKey : null) : flipKey;

  const flash = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1400);
  }, []);

  const keyMarks = useMemo(() => {
    const m: Record<string, string> = {};
    for (const r of rows) {
      for (let i = 0; i < 5; i++) {
        const ch = r.word[i]?.toLowerCase();
        const mark = r.pattern[i];
        if (ch && (!m[ch] || RANK[mark] > RANK[m[ch]])) m[ch] = mark;
      }
    }
    return m;
  }, [rows]);

  const typed = slots.map((c) => c ?? " ").join("");
  const submit = useCallback(async () => {
    if (locked) return;
    const word = slots.join("");
    if (slots.some((c) => !c)) {
      setShake(true);
      flash(slots.every((c) => !c) ? "Type a word" : "Fill in all 5 letters");
      return;
    }
    if (!isValidWord(word)) {
      setShake(true);
      flash("Not in word list");
      return;
    }
    setBusy(true);
    const row = rows.length;
    try {
      const res = await api<GuessResponse>(`/api/games/${code}/guess`, {
        method: "POST",
        body: { idx: hurdle.idx, row, word },
      });
      setLocal((l) => ({ ...l, [`${res.idx}:${res.row}`]: { word: res.word.toUpperCase(), pattern: res.pattern, prefilled: false } }));
      setFlipKey(`${res.idx}:${res.row}`);
      setSlots([null, null, null, null, null]);
      setCursor(0);
      if (res.pattern === SOLVED) setTimeout(() => setWon(true), 550);
      onChange();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "NOT_A_WORD") setShake(true);
        flash(err.message);
        if (err.code === "CONFLICT") onChange();
      }
    } finally {
      setBusy(false);
    }
  }, [locked, slots, rows.length, code, hurdle.idx, onChange, flash]);

  const giveUpNow = useCallback(async () => {
    if (locked) return;
    const name = hurdle.idx === HURDLE_COUNT - 1 ? "the final hurdle" : `hurdle ${hurdle.idx + 1}`;
    if (!confirm(`Give up on ${name}? You'll see the word and it counts as missed${penaltySeconds ? ` (+${penaltySeconds}s)` : ""}.`)) return;
    setBusy(true);
    try {
      await api(`/api/games/${code}/giveup`, { method: "POST", body: { idx: hurdle.idx } });
      onChange();
    } catch (err) {
      if (err instanceof ApiClientError) flash(err.message);
    } finally {
      setBusy(false);
    }
  }, [locked, hurdle.idx, penaltySeconds, code, onChange, flash]);

  const press = useCallback(
    (k: string) => {
      if (locked) return;
      if (k === "enter") return void submit();
      if (!blankKey && (k === "left" || k === "right" || k === "blank")) return;
      if (k === "left") return setCursor((c) => Math.max(0, c - 1));
      if (k === "right") return setCursor((c) => Math.min(5, c + 1));
      if (k === "back") {
        // Clear the square before the cursor (or under it, at the start) and step back.
        const at = cursor > 0 && !slots[Math.min(cursor, 4)] ? cursor - 1 : Math.min(cursor, 4);
        setSlots((s) => s.map((c, i) => (i === at ? null : c)));
        setCursor(at);
        return;
      }
      if (cursor > 4) return;
      if (k === "blank") {
        setSlots((s) => s.map((c, i) => (i === cursor ? null : c)));
        setCursor(cursor + 1);
        return;
      }
      if (/^[a-z]$/.test(k)) {
        setSlots((s) => s.map((c, i) => (i === cursor ? k : c)));
        setCursor(cursor + 1);
      }
    },
    [locked, submit, cursor, slots, blankKey],
  );

  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "Enter") press("enter");
      else if (e.key === "Backspace") press("back");
      else if (e.key === " ") {
        e.preventDefault();
        press("blank");
      } else if (e.key === "ArrowLeft") press("left");
      else if (e.key === "ArrowRight") press("right");
      else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toLowerCase());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, readOnly]);

  useEffect(() => {
    if (!shake) return;
    const t = setTimeout(() => setShake(false), 450);
    return () => clearTimeout(t);
  }, [shake]);

  const left = hurdle.typedAllowed - typedCount;
  const tile = "min(58px, calc((100vw - 56px) / 5), calc((100dvh - 375px) / 6))";

  return (
    <div className="flex flex-1 flex-col items-center">
      <div className="text-muted mb-2 flex w-full max-w-sm items-center justify-between px-1 text-sm">
        <span className="font-display text-base text-white">
          {hurdle.idx === HURDLE_COUNT - 1 ? "Final hurdle" : `Hurdle ${hurdle.idx + 1}`}
        </span>
        <span aria-live="polite">
          {done ? "" : `${left} ${left === 1 ? "try" : "tries"} left`}
        </span>
        {readOnly || done ? (
          <span className="w-20" />
        ) : (
          <button
            type="button"
            onClick={giveUpNow}
            disabled={locked}
            className="rounded-full border border-white/20 bg-white/5 px-3 py-1 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-40"
          >
            🏳️ Give up
          </button>
        )}
      </div>

      <div className="relative flex flex-col gap-[6px]" role="grid" aria-label="Your guesses">
        {toast && (
          <div className="toast absolute -top-2 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-white px-3 py-2 text-sm font-bold whitespace-nowrap text-[#101733] shadow-lg" role="alert">
            {toast}
          </div>
        )}
        {Array.from({ length: ROWS }, (_, r) => {
          const row = rows[r];
          if (row) {
            return (
              <TileRow
                key={r}
                letters={row.word}
                pattern={row.pattern}
                prefilled={row.prefilled}
                flip={flipping === `${hurdle.idx}:${r}` && !row.prefilled}
                win={won && row.pattern === SOLVED}
                size={tile}
              />
            );
          }
          const current = r === rows.length && !done;
          return (
            <TileRow
              key={r}
              letters={current ? typed.toUpperCase() : ""}
              shake={current && shake}
              size={tile}
              cursor={current && !locked && blankKey ? cursor : undefined}
              onTap={current && !locked && blankKey ? (i) => setCursor(i) : undefined}
            />
          );
        })}
      </div>

      <div className="mt-auto w-full max-w-lg px-1.5 pt-3 pb-2 select-none" aria-label="Keyboard">
        {KEYS.map((row, i) => (
          <div key={row} className={`mb-1.5 flex gap-1.5 ${i === 1 ? "px-[5%]" : ""}`}>
            {i === 2 && (
              <button type="button" className="key key-wide" onClick={() => press("enter")} disabled={locked} aria-label="Enter">
                ENTER
              </button>
            )}
            {row.split("").map((k) => (
              <button key={k} type="button" className="key" data-mark={keyMarks[k]} onClick={() => press(k)} disabled={locked}>
                {k}
              </button>
            ))}
            {i === 2 && (
              <>
                {blankKey && (
                  <button type="button" className="key key-wide" onClick={() => press("blank")} disabled={locked} aria-label="Blank: skip a square">
                    BLANK
                  </button>
                )}
                <button type="button" className="key key-wide" onClick={() => press("back")} disabled={locked} aria-label="Delete">
                  ⌫
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
