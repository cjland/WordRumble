"use client";

import { useEffect, useId, useState } from "react";
import QRCode from "qrcode";
import type { HurdleStatus, PublicHurdleDTO, RacerDTO } from "@/lib/dto";
import { pieceEmoji } from "@/lib/pieces";
import { HURDLE_COUNT, formatMs, formatScore, ordinal, type Scoring } from "@/lib/rules";

/* ---------- Hurdle icons ---------- */

type Palette = { bar: string; stripe: string; badge: string; badgeText: string; badgeEdge: string; glow?: string };

const PALETTES: Record<HurdleStatus, Palette> = {
  PENDING: { bar: "#cfd8ee", stripe: "#8f9cc2", badge: "#1d2847", badgeText: "#ffffff", badgeEdge: "#8f9cc2" },
  ACTIVE: { bar: "#f7b928", stripe: "#fff4d6", badge: "#f7b928", badgeText: "#1b1300", badgeEdge: "#fff0b8", glow: "#39e36b" },
  SOLVED: { bar: "#2fbf6c", stripe: "#a6f0c4", badge: "#2fbf6c", badgeText: "#06210f", badgeEdge: "#a6f0c4" },
  MISSED: { bar: "#e2566a", stripe: "#ffc2ca", badge: "#e2566a", badgeText: "#2a060c", badgeEdge: "#ffc2ca" },
};

/**
 * A glossy track hurdle with its number on a badge (the final one has a chequered bar, laurels and
 * a finish-line floor). Colour shows the state, and the number + label keep it readable without colour.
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
  const uid = useId().replace(/:/g, "");
  const c = PALETTES[status];
  const knocked = status === "MISSED";
  const w = size * 1.25;
  return (
    <svg
      width={w}
      height={size}
      viewBox="0 0 125 100"
      role="img"
      aria-label={label}
      style={c.glow ? { filter: `drop-shadow(0 0 ${Math.max(2, size / 12)}px ${c.glow})` } : undefined}
      className={status === "ACTIVE" ? "pulse" : undefined}
    >
      <defs>
        <linearGradient id={`post${uid}`} x1="0" x2="1">
          <stop offset="0" stopColor="#9aa9d0" />
          <stop offset="0.5" stopColor="#7384b3" />
          <stop offset="1" stopColor="#53628f" />
        </linearGradient>
        <linearGradient id={`shine${uid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`bar${uid}`}>
          <rect x="16" y="30" width="93" height="18" rx="4" />
        </clipPath>
        <pattern id={`chk${uid}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <rect width="12" height="12" fill="#e9eefb" />
          <rect width="6" height="6" fill="#1b2340" />
          <rect x="6" y="6" width="6" height="6" fill="#1b2340" />
        </pattern>
      </defs>

      {/* floor: shadow, or a chequered finish line on the final hurdle */}
      {final ? (
        <polygon points="14,92 111,92 120,99 5,99" fill={`url(#chk${uid})`} opacity="0.85" />
      ) : (
        <ellipse cx="62" cy="94" rx="50" ry="5" fill="#000" opacity="0.35" />
      )}

      {/* posts and feet */}
      {status === "ACTIVE" && (
        <g fill="none" stroke={c.glow} strokeWidth="5" opacity="0.9">
          <rect x="17" y="32" width="10" height="56" rx="5" />
          <rect x="98" y="32" width="10" height="56" rx="5" />
          <rect x="4" y="82" width="32" height="12" rx="6" />
          <rect x="89" y="82" width="32" height="12" rx="6" />
        </g>
      )}
      <rect x="17" y="32" width="10" height="56" rx="5" fill={`url(#post${uid})`} />
      <rect x="98" y="32" width="10" height="56" rx="5" fill={`url(#post${uid})`} />
      <rect x="4" y="82" width="32" height="12" rx="6" fill={`url(#post${uid})`} />
      <rect x="89" y="82" width="32" height="12" rx="6" fill={`url(#post${uid})`} />

      {/* the bar (tipped over when missed) */}
      <g transform={knocked ? "rotate(14 62 39) translate(0 6)" : undefined}>
        <g clipPath={`url(#bar${uid})`}>
          {final ? (
            <rect x="16" y="30" width="93" height="18" fill={`url(#chk${uid})`} />
          ) : (
            <>
              <rect x="16" y="30" width="93" height="18" fill={c.bar} />
              {[0, 1, 2, 3, 4, 5, 6].map((k) => (
                <polygon key={k} points={`${20 + k * 15},48 ${28 + k * 15},48 ${40 + k * 15},30 ${32 + k * 15},30`} fill={c.stripe} />
              ))}
            </>
          )}
          <rect x="16" y="30" width="93" height="18" fill={`url(#shine${uid})`} />
        </g>
        <rect x="16" y="30" width="93" height="18" rx="4" fill="none" stroke="#0b1028" strokeOpacity="0.55" strokeWidth="2" />
        {final && status !== "PENDING" && (
          <rect x="16" y="30" width="93" height="18" rx="4" fill={c.bar} opacity="0.35" />
        )}
      </g>

      {/* laurels on the final hurdle */}
      {final && (
        <g fill="#f2b631">
          {[0, 1, 2, 3].map((k) => (
            <g key={k}>
              <ellipse cx={34 - k * 4} cy={22 - k * 5} rx="4" ry="2.2" transform={`rotate(${-40 - k * 10} ${34 - k * 4} ${22 - k * 5})`} />
              <ellipse cx={91 + k * 4} cy={22 - k * 5} rx="4" ry="2.2" transform={`rotate(${40 + k * 10} ${91 + k * 4} ${22 - k * 5})`} />
            </g>
          ))}
        </g>
      )}

      {/* number badge */}
      <rect x="44" y="3" width="37" height="26" rx="8" fill={c.badge} stroke={c.badgeEdge} strokeWidth="2.5" />
      <text
        x="62.5"
        y="23.5"
        textAnchor="middle"
        fontFamily="Fredoka Variable, Fredoka, ui-rounded, system-ui, sans-serif"
        fontWeight="700"
        fontSize="21"
        fill={c.badgeText}
      >
        {status === "SOLVED" ? "✓" : status === "MISSED" ? "✗" : (number ?? "")}
      </text>
    </svg>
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
                <div key={h.idx} className="flex flex-col items-center" style={{ width: icon * 1.25 + 6 }}>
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
            <div className={`w-32 text-right font-mono font-bold tabular-nums ${big ? (roomy ? "text-5xl" : "text-3xl") : "text-lg"} ${r.finished ? "text-good" : ""}`}>
              {formatScore(scoring, r.score)}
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
