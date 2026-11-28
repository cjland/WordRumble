"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { HurdleStatus, PublicHurdleDTO, RacerDTO } from "@/lib/dto";
import { pieceEmoji } from "@/lib/pieces";
import { HURDLE_COUNT, formatScore, ordinal, type Scoring } from "@/lib/rules";

/* ---------- Hurdle icons ---------- */

/** Artwork per state (cut from the supplied hurdle artwork; see public/brand/hurdles). */
function hurdleArt(status: HurdleStatus, final: boolean): string {
  if (final) return status === "SOLVED" ? "final-solved" : status === "MISSED" ? "final-missed" : "final";
  return status === "ACTIVE" ? "active" : status === "SOLVED" ? "solved" : status === "MISSED" ? "missed" : "pending";
}

const BADGE: Record<HurdleStatus, { bg: string; fg: string; edge: string }> = {
  PENDING: { bg: "#1d2847", fg: "#ffffff", edge: "#8f9cc2" },
  ACTIVE: { bg: "#f7b928", fg: "#1b1300", edge: "#fff0b8" },
  SOLVED: { bg: "#23a35a", fg: "#ffffff", edge: "#a6f0c4" },
  MISSED: { bg: "#d64457", fg: "#ffffff", edge: "#ffc2ca" },
};

/**
 * A hurdle from the Word Rumble artwork, with its number on a badge drawn on top (so the number
 * is real text and the badge colour follows the state). Current = yellow with a green glow,
 * cleared = green with ✓, missed = red with ✗, the final one has the chequered bar and laurels.
 */
export function HurdleIcon({
  status,
  final,
  size = 36,
  label,
  number,
}: {
  status: HurdleStatus;
  final?: boolean;
  size?: number;
  label?: string;
  number?: number;
}) {
  const b = BADGE[status];
  const glowFinal = final && status === "ACTIVE";
  return (
    <span
      role="img"
      aria-label={label}
      className={`relative inline-block shrink-0 ${status === "ACTIVE" ? "pulse" : ""}`}
      style={{ width: size * (240 / 234), height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/brand/hurdles/${hurdleArt(status, Boolean(final))}.webp`}
        alt=""
        draggable={false}
        className="absolute inset-0 h-full w-full select-none"
        style={glowFinal ? { filter: "drop-shadow(0 0 3px #39e36b) drop-shadow(0 0 6px #39e36b)" } : undefined}
      />
      <span
        aria-hidden
        className="absolute flex items-center justify-center rounded-[28%] font-black leading-none"
        style={{
          left: final ? "35%" : "37%",
          width: final ? "29%" : "27%",
          top: "8%",
          height: "23%",
          background: b.bg,
          color: b.fg,
          border: `${Math.max(1, size / 40)}px solid ${b.edge}`,
          fontSize: size * 0.2,
          fontFamily: "var(--font-display)",
          boxShadow: status === "ACTIVE" ? "0 0 6px rgba(247,185,40,0.7)" : undefined,
        }}
      >
        {status === "SOLVED" ? "✓" : status === "MISSED" ? "✗" : (number ?? "")}
      </span>
    </span>
  );
}

const STATUS_WORD: Record<HurdleStatus, string> = { PENDING: "not started", ACTIVE: "in progress", SOLVED: "cleared", MISSED: "missed" };

export function HurdleTrack({ statuses, size = 36, current }: { statuses: HurdleStatus[]; size?: number; current?: number }) {
  return (
    <div className="flex items-end justify-center gap-0.5" aria-label="Hurdles">
      {statuses.map((s, i) => (
        <div key={i} className={`rounded-lg p-0.5 ${current === i && s !== "ACTIVE" ? "bg-white/10" : ""}`}>
          <HurdleIcon status={s} final={i === HURDLE_COUNT - 1} size={size} number={i + 1} label={`Hurdle ${i + 1}: ${STATUS_WORD[s]}`} />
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
  cursor,
  onTap,
}: {
  /** Use " " for an empty square. */
  letters: string;
  pattern?: string;
  prefilled?: boolean;
  flip?: boolean;
  shake?: boolean;
  win?: boolean;
  size: number | string;
  /** The square being typed into (current row only). */
  cursor?: number;
  /** Tap a square to move the cursor there. */
  onTap?: (i: number) => void;
}) {
  const font = typeof size === "number" ? size * 0.55 : `calc(${size} * 0.55)`;
  return (
    <div className={`row flex gap-[6px] ${shake ? "shake" : ""} ${win ? "win" : ""}`} role="row">
      {Array.from({ length: 5 }, (_, i) => {
        const ch = (letters[i] ?? "").trim();
        const mark = pattern?.[i];
        const isCursor = cursor === i;
        return (
          <div
            key={i}
            role="gridcell"
            onClick={onTap ? () => onTap(i) : undefined}
            aria-label={ch ? `${ch}${mark ? ` ${mark === "G" ? "correct" : mark === "Y" ? "wrong spot" : "not in word"}` : ""}` : "empty"}
            className={`tile ${flip && mark ? "flip" : ""}`}
            data-filled={ch && !mark ? "true" : undefined}
            data-mark={mark}
            data-prefilled={prefilled ? "true" : undefined}
            style={{
              width: size,
              fontSize: font,
              animationDelay: flip && mark ? `${i * 90}ms` : win ? `${i * 80}ms` : undefined,
              cursor: onTap ? "pointer" : undefined,
              ...(isCursor ? { borderColor: "var(--accent)", boxShadow: "0 0 0 2px rgba(244,193,79,0.45)" } : {}),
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

/**
 * The Word Rumble logo from the brand artwork. "full" has the letter tiles above the wordmark
 * (landing page, TV lobby); "mark" is just the wordmark for headers.
 */
export function Logo({ variant = "mark", height = 40, className = "" }: { variant?: "full" | "mark"; height?: number; className?: string }) {
  const src = variant === "full" ? "/brand/word-rumble-logo.webp" : "/brand/word-rumble-wordmark.webp";
  const ratio = variant === "full" ? 900 / 635 : 700 / 336;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Word Rumble"
      width={Math.round(height * ratio)}
      height={height}
      className={`select-none ${className}`}
      style={{ height, width: "auto" }}
      draggable={false}
    />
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

export function hurdleName(idx: number): string {
  return idx === HURDLE_COUNT - 1 ? "Final hurdle" : `Hurdle ${idx + 1}`;
}

/** Who's still on the current hurdle (empty during its countdown). */
export function stillGoing(racers: RacerDTO[], idx: number): RacerDTO[] {
  // (racers still solving the current hurdle)
  return racers.filter((r) => r.racing && r.hurdles[idx]?.status === "ACTIVE");
}

/* ---------- Race board (TV / host) ---------- */

export function RaceBoard({ racers, big, scoring = "time" }: { racers: RacerDTO[]; now?: number; big?: boolean; scoring?: Scoring }) {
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
                <div key={h.idx} className="flex flex-col items-center" style={{ width: icon * 1.03 + 6 }}>
                  <HurdleIcon status={h.status} final={h.idx === HURDLE_COUNT - 1} size={icon} number={h.idx + 1} label={`Hurdle ${h.idx + 1}`} />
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
            <div className={`${big ? "w-32" : "w-16 sm:w-24"} shrink-0 text-right font-mono font-bold tabular-nums ${big ? (roomy ? "text-5xl" : "text-3xl") : "text-base sm:text-lg"} ${r.finished ? "text-good" : ""}`}>
              {formatScore(scoring, r.score)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Flags ---------- */

function FlagShape({ x, flip }: { x: number; flip?: boolean }) {
  const cells = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) if ((r + c) % 2 === 0) cells.push(<rect key={`${r}${c}`} x={c * 5} y={r * 5} width="5" height="5" fill="#111827" />);
  return (
    <g transform={`translate(${x} 0) ${flip ? "scale(-1 1)" : ""}`}>
      <g transform="rotate(-24 0 40)">
        <rect x="-1.5" y="2" width="3" height="40" rx="1.5" fill="#c9d3ea" />
        <g transform="translate(1.5 3)">
          <rect width="25" height="20" rx="2" fill="#f5f7ff" />
          {cells}
        </g>
      </g>
    </g>
  );
}

/** Crossed chequered flags (drawn, so they look the same on every phone and PC). */
export function CrossedFlags({ size = 64, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="-6 -4 62 50" className={className} aria-hidden>
      <FlagShape x={14} flip />
      <FlagShape x={36} />
    </svg>
  );
}

/** A single small chequered flag for buttons and headings. */
export function Flag({ size = 22 }: { size?: number }) {
  const cells = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) if ((r + c) % 2 === 0) cells.push(<rect key={`${r}${c}`} x={4 + c * 4} y={3 + r * 4} width="4" height="4" fill="#111827" />);
  return (
    <svg width={size} height={size} viewBox="0 0 22 22" aria-hidden className="inline-block align-[-0.15em]">
      <rect x="2" y="2" width="2" height="19" rx="1" fill="currentColor" />
      <rect x="4" y="3" width="16" height="12" rx="1.5" fill="#f5f7ff" />
      {cells}
    </svg>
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
