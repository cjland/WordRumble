"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiClientError } from "@/lib/client/api";
import type { MyHurdleDTO, RowDTO } from "@/lib/dto";
import { HURDLE_COUNT, ROWS, SOLVED, formatMs } from "@/lib/rules";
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
}: {
  code: string;
  hurdle: MyHurdleDTO;
  now: number;
  onChange: () => void;
  /** Watching someone else's phone: no typing, new rows flip in as they arrive. */
  readOnly?: boolean;
}) {
  const [typed, setTyped] = useState("");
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
  const locked = readOnly || busy || done || notOpen;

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

  const submit = useCallback(async () => {
    if (locked) return;
    if (typed.length < 5) {
      setShake(true);
      flash("Not enough letters");
      return;
    }
    if (!isValidWord(typed)) {
      setShake(true);
      flash("Not in word list");
      return;
    }
    setBusy(true);
    const row = rows.length;
    try {
      const res = await api<GuessResponse>(`/api/games/${code}/guess`, {
        method: "POST",
        body: { idx: hurdle.idx, row, word: typed },
      });
      setLocal((l) => ({ ...l, [`${res.idx}:${res.row}`]: { word: res.word.toUpperCase(), pattern: res.pattern, prefilled: false } }));
      setFlipKey(`${res.idx}:${res.row}`);
      setTyped("");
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
  }, [locked, typed, rows.length, code, hurdle.idx, onChange, flash]);

  const press = useCallback(
    (k: string) => {
      if (locked) return;
      if (k === "enter") return void submit();
      if (k === "back") return setTyped((t) => t.slice(0, -1));
      if (/^[a-z]$/.test(k)) setTyped((t) => (t.length < 5 ? t + k : t));
    },
    [locked, submit],
  );

  useEffect(() => {
    if (readOnly) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "Enter") press("enter");
      else if (e.key === "Backspace") press("back");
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

  const elapsed = hurdle.openedAt ? Math.max(0, now - new Date(hurdle.openedAt).getTime()) : 0;
  const left = hurdle.typedAllowed - typedCount;
  const tile = "min(58px, calc((100vw - 56px) / 5), calc((100dvh - 330px) / 6))";

  return (
    <div className="flex flex-1 flex-col items-center">
      <div className="text-muted mb-2 flex w-full max-w-sm items-center justify-between px-1 text-sm">
        <span className="font-display text-base text-white">
          {hurdle.idx === HURDLE_COUNT - 1 ? "Final hurdle" : `Hurdle ${hurdle.idx + 1}`}
        </span>
        <span aria-live="polite">
          {done ? "" : `${left} ${left === 1 ? "try" : "tries"} left`}
        </span>
        <span className="font-mono text-base text-white tabular-nums" aria-label="Time on this hurdle">
          ⏱ {formatMs(elapsed)}
        </span>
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
          return <TileRow key={r} letters={current ? typed.toUpperCase() : ""} shake={current && shake} size={tile} />;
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
              <button type="button" className="key key-wide" onClick={() => press("back")} disabled={locked} aria-label="Delete">
                DELETE
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
