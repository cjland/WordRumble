"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { HurdleStatus, PublicHurdleDTO, RacerDTO } from "@/lib/dto";
import { pieceEmoji } from "@/lib/pieces";
import { HURDLE_COUNT, formatMs, ordinal } from "@/lib/rules";

/* ---------- Hurdle icons ---------- */

const STATUS_COLOR: Record<HurdleStatus, string> = {
  PENDING: "#6d7599",
  ACTIVE: "#f4c14f",
  SOLVED: "#2ea865",
  MISSED: "#e05a6a",
};

/** A track hurdle (or a chequered flag for the final one), coloured by status. */
export function HurdleIcon({ status, final, size = 36, label }: { status: HurdleStatus; final?: boolean; size?: number; label?: string }) {
  const c = STATUS_COLOR[status];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={label}
      className={status === "ACTIVE" ? "pulse" : undefined}
    >
      {final ? (
        <g>
          <rect x="7" y="4" width="3" height="33" rx="1.5" fill={c} />
          <g transform="translate(10 5)">
            {[0, 1, 2, 3].map((r) =>
              [0, 1, 2, 3, 4].map((col) => (
                <rect
                  key={`${r}-${col}`}
                  x={col * 5}
                  y={r * 4.5}
                  width="5"
                  height="4.5"
                  fill={(r + col) % 2 === 0 ? c : "transparent"}
                  stroke={c}
                  strokeWidth="0.6"
                />
              )),
            )}
          </g>
        </g>
      ) : (
        <g fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="9" width="30" height="8" rx="2" fill={status === "PENDING" ? "none" : c} />
          <path d="M10 17 V33 M30 17 V33 M6 33 H14 M26 33 H34" />
        </g>
      )}
      {status === "SOLVED" && !final && <path d="M14 13 l4 3 l8 -7" stroke="#0d1f15" strokeWidth="2.6" fill="none" strokeLinecap="round" />}
      {status === "MISSED" && !final && <path d="M15 10 l10 6 M25 10 l-10 6" stroke="#2a0d12" strokeWidth="2.6" strokeLinecap="round" />}
    </svg>
  );
}

const STATUS_WORD: Record<HurdleStatus, string> = { PENDING: "not started", ACTIVE: "in progress", SOLVED: "cleared", MISSED: "missed" };

export function HurdleTrack({ statuses, size = 36, current }: { statuses: HurdleStatus[]; size?: number; current?: number }) {
  return (
    <div className="flex items-end justify-center gap-2" aria-label="Hurdles">
      {statuses.map((s, i) => (
        <div key={i} className={`rounded-lg p-0.5 ${current === i ? "bg-white/10" : ""}`}>
          <HurdleIcon status={s} final={i === HURDLE_COUNT - 1} size={size} label={`Hurdle ${i + 1}: ${STATUS_WORD[s]}`} />
        </div>
      ))}
    </div>
  );
}

/* ---------- Tiles ---------- */

export function TileRow({
  letters,
  pattern,
  prefilled,
  flip,
  shake,
  win,
  size,
}: {
  letters: string;
  pattern?: string;
  prefilled?: boolean;
  flip?: boolean;
  shake?: boolean;
  win?: boolean;
  size: number | string;
}) {
  const font = typeof size === "number" ? size * 0.55 : `calc(${size} * 0.55)`;
  return (
    <div className={`row flex gap-[6px] ${shake ? "shake" : ""} ${win ? "win" : ""}`} role="row">
      {Array.from({ length: 5 }, (_, i) => {
        const ch = letters[i] ?? "";
        const mark = pattern?.[i];
        return (
          <div
            key={i}
            role="gridcell"
            aria-label={ch ? `${ch}${mark ? ` ${mark === "G" ? "correct" : mark === "Y" ? "wrong spot" : "not in word"}` : ""}` : "empty"}
            className={`tile ${flip && mark ? "flip" : ""}`}
            data-filled={ch && !mark ? "true" : undefined}
            data-mark={mark}
            data-prefilled={prefilled ? "true" : undefined}
            style={{
              width: size,
              fontSize: font,
              animationDelay: flip && mark ? `${i * 90}ms` : win ? `${i * 80}ms` : undefined,
            }}
          >
            {ch}
          </div>
        );
      })}
    </div>
  );
}

/** Colour-only grid for someone else's hurdle (6 rows). */
export function MiniGrid({ h, size = 10 }: { h: PublicHurdleDTO | undefined; size?: number }) {
  const rows = h?.patterns ?? [];
  return (
    <div className="flex flex-col gap-[2px]" style={{ ["--mini" as string]: `${size}px` }} aria-hidden>
      {Array.from({ length: 6 }, (_, r) => (
        <div key={r} className="flex gap-[2px]">
          {Array.from({ length: 5 }, (_, c) => (
            <div key={c} className="mini" data-mark={rows[r]?.[c]} style={r < (h?.prefilledRows ?? 0) ? { opacity: 0.45 } : undefined} />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ---------- Misc ---------- */

export function Piece({ id, size = 28 }: { id: string; size?: number }) {
  return (
    <span aria-hidden style={{ fontSize: size, lineHeight: 1 }}>
      {pieceEmoji(id)}
    </span>
  );
}

export function QR({ url, size = 220 }: { url: string; size?: number }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#0b1028", light: "#ffffff" } }).then((s) => live && setSvg(s));
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <div
      className="overflow-hidden rounded-2xl bg-white p-2 shadow-xl"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`QR code for ${url}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <div className={`font-display flex items-center gap-2 font-bold ${className}`}>
      <HurdleIcon status="ACTIVE" size={34} />
      <span>
        Word <span className="text-accent">Rumble</span>
      </span>
    </div>
  );
}

/** Big 3-2-1 overlay before the race (ms = time left). */
export function Countdown({ ms, label = "Get ready…" }: { ms: number; label?: string }) {
  const n = Math.ceil(ms / 1000);
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b1028]/90" aria-live="assertive">
      <div className="font-display text-muted mb-4 text-[4vmin]">{label}</div>
      <div key={n} className="count-in font-display text-accent text-[30vmin] leading-none font-bold">
        {n > 0 ? n : "GO!"}
      </div>
    </div>
  );
}

export function placeBadge(place: number | null) {
  if (!place) return "";
  return place === 1 ? "🥇" : place === 2 ? "🥈" : place === 3 ? "🥉" : ordinal(place);
}

/** Running time for a racer, including the hurdle they're on now. */
export function liveTotal(r: RacerDTO, now: number): number {
  let total = r.totalMs;
  if (!r.finished) {
    const cur = r.hurdles.find((h) => h.status === "ACTIVE");
    if (cur?.openedAt) total += Math.max(0, now - new Date(cur.openedAt).getTime());
  }
  return total;
}

export function hurdleName(idx: number): string {
  return idx === HURDLE_COUNT - 1 ? "Final hurdle" : `Hurdle ${idx + 1}`;
}

/** Who's still on the current hurdle (empty during its countdown). */
export function stillGoing(racers: RacerDTO[], idx: number): RacerDTO[] {
  return racers.filter((r) => r.racing && r.hurdles[idx]?.status === "ACTIVE");
}

/* ---------- Race board (TV / host) ---------- */

export function RaceBoard({ racers, now, big }: { racers: RacerDTO[]; now: number; big?: boolean }) {
  const list = racers.filter((r) => r.racing);
  const compact = list.length > 8;
  const roomy = big && list.length <= 4;
  const icon = big ? (compact ? 30 : roomy ? 58 : 42) : 26;
  const mini = big ? (compact ? 7 : roomy ? 15 : 10) : 6;
  return (
    <div className="flex flex-col gap-2" role="table" aria-label="Race standings">
      {list.map((r) => {
        const cur = r.hurdles.find((h) => h.status === "ACTIVE");
        return (
          <div
            key={r.id}
            role="row"
            className={`panel flex items-center gap-3 px-3 ${big ? (compact ? "py-1.5" : roomy ? "py-6" : "py-3") : "py-2"} ${r.finished ? "border-good/60" : ""}`}
          >
            <div className={`font-display w-12 text-center font-bold ${big ? "text-3xl" : "text-xl"}`}>{placeBadge(r.place)}</div>
            <Piece id={r.piece} size={big ? (compact ? 30 : roomy ? 60 : 40) : 26} />
            <div className={`font-display min-w-0 flex-1 truncate font-semibold ${big ? (compact ? "text-2xl" : roomy ? "text-5xl" : "text-3xl") : "text-lg"}`}>
              {r.name}
            </div>
            <div className="flex items-center gap-1.5">
              {r.hurdles.map((h) => (
                <div key={h.idx} className="flex flex-col items-center" style={{ width: icon + 14 }}>
                  <HurdleIcon status={h.status} final={h.idx === HURDLE_COUNT - 1} size={icon} label={`Hurdle ${h.idx + 1}`} />
                  <span className={`text-muted whitespace-nowrap tabular-nums ${big ? (roomy ? "text-lg" : "text-sm") : "text-[10px]"}`}>
                    {h.status === "SOLVED"
                      ? `${h.attempts} ${h.attempts === 1 ? "try" : "tries"}`
                      : h.status === "MISSED"
                        ? "missed"
                        : h.status === "ACTIVE"
                          ? "now"
                          : "\u00a0"}
                  </span>
                </div>
              ))}
            </div>
            <div className="hidden sm:block">{cur ? <MiniGrid h={cur} size={mini} /> : <div style={{ width: mini * 5 + 8 }} />}</div>
            <div className={`w-32 text-right font-mono font-bold tabular-nums ${big ? (roomy ? "text-5xl" : "text-3xl") : "text-lg"} ${r.finished ? "text-good" : ""}`}>
              {formatMs(liveTotal(r, now))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Final results ---------- */

export function ResultsTable({ racers, words, big }: { racers: RacerDTO[]; words: string[] | null; big?: boolean }) {
  const list = racers.filter((r) => r.racing);
  return (
    <div className="overflow-x-auto">
      <table className={`w-full border-separate border-spacing-y-1 ${big ? "text-2xl" : "text-sm"}`}>
        <thead className="text-muted">
          <tr>
            <th className="px-2 text-left font-normal">Place</th>
            <th className="px-2 text-left font-normal">Player</th>
            {Array.from({ length: HURDLE_COUNT }, (_, i) => (
              <th key={i} className="px-2 text-center font-normal">
                {i === HURDLE_COUNT - 1 ? "Final" : `#${i + 1}`}
                {words && <div className="font-mono text-xs tracking-widest text-white/70">{words[i]}</div>}
              </th>
            ))}
            <th className="px-2 text-right font-normal">Tries</th>
            <th className="px-2 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} className="bg-white/5">
              <td className="rounded-l-lg px-2 py-1.5 font-bold">{placeBadge(r.place)}</td>
              <td className="px-2 py-1.5">
                <span className="mr-2">
                  <Piece id={r.piece} size={big ? 28 : 18} />
                </span>
                {r.name}
                {!r.finished && <span className="text-muted ml-2 text-xs">(didn&apos;t finish)</span>}
              </td>
              {r.hurdles.map((h) => (
                <td key={h.idx} className="px-2 py-1.5 text-center tabular-nums">
                  {h.status === "SOLVED" ? (
                    <span>
                      {formatMs(h.ms ?? 0)}
                      <span className="text-muted block text-xs">
                        {h.attempts} {h.attempts === 1 ? "try" : "tries"}
                      </span>
                    </span>
                  ) : h.status === "MISSED" ? (
                    <span className="text-bad">
                      ✗ {formatMs(h.ms ?? 0)}
                      <span className="block text-xs">+penalty</span>
                    </span>
                  ) : (
                    <span className="text-muted">–</span>
                  )}
                </td>
              ))}
              <td className="px-2 py-1.5 text-right tabular-nums">{r.attempts}</td>
              <td className="rounded-r-lg px-2 py-1.5 text-right font-mono font-bold tabular-nums">{formatMs(r.totalMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function useConfetti(on: boolean) {
  useEffect(() => {
    if (!on) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    import("canvas-confetti").then(({ default: confetti }) => {
      if (cancelled) return;
      confetti({ particleCount: 160, spread: 90, origin: { y: 0.6 } });
      setTimeout(() => !cancelled && confetti({ particleCount: 120, spread: 120, origin: { y: 0.4 } }), 500);
    });
    return () => {
      cancelled = true;
    };
  }, [on]);
}
