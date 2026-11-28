"use client";

import { useState } from "react";
import type { GameStateDTO, RacerDTO } from "@/lib/dto";
import { pieceEmoji } from "@/lib/pieces";
import { HURDLE_COUNT, formatMs, formatScore } from "@/lib/rules";

/**
 * "Who's Winning?": leader card, 2nd/3rd cards, full table with progress checks and a
 * tap-to-open round breakdown, plus the fastest hurdle so far. Used on phones between hurdles
 * and at the end, and (with `big`) on the TV.
 */
export function Standings({
  state,
  subtitle,
  big = false,
  meId,
  title = "Who's Winning?",
}: {
  state: GameStateDTO;
  subtitle: string;
  big?: boolean;
  meId?: string;
  title?: string;
}) {
  const racers = state.racers.filter((r) => r.racing);
  const [open, setOpen] = useState<string | null>(null);
  const openId = open ?? racers[0]?.id ?? null;
  const [first, second, third] = racers;
  const scoreLabel = state.scoring === "tries" ? "Tries" : state.scoring === "triesTime" ? "Score" : "Total time";
  const gap = (r: RacerDTO, to: RacerDTO) =>
    state.scoring === "tries" ? `+${r.score - to.score}` : `+${formatMs(Math.max(0, r.score - to.score))}`;

  return (
    <section className={`mx-auto w-full ${big ? "max-w-6xl" : "max-w-md"} flex flex-col gap-4`} aria-label={title}>
      <header className="text-center">
        <h2 className={`font-display flex items-center justify-center gap-3 font-bold ${big ? "text-6xl" : "text-4xl"}`}>
          <Sparks /> {title} <Sparks flip />
        </h2>
        <p className={`text-muted ${big ? "text-2xl" : "text-lg"}`}>{subtitle}</p>
      </header>

      {first && <LeaderCard r={first} second={second} state={state} big={big} isMe={first.id === meId} />}

      {(second || third) && (
        <div className="grid grid-cols-2 gap-3">
          {[second, third].map((r, i) =>
            r ? (
              <PodiumCard key={r.id} r={r} state={state} n={i + 2} gap={first ? gap(r, first) : ""} big={big} isMe={r.id === meId} />
            ) : (
              <div key={i} />
            ),
          )}
        </div>
      )}

      <div role="table" aria-label="Standings" className="flex flex-col gap-1.5">
        <div role="row" className={`text-muted grid items-center gap-2 px-3 font-semibold tracking-wide uppercase ${big ? "text-base" : "text-[11px]"} grid-cols-[2.2rem_1fr_auto_2.5rem_auto]`}>
          <span role="columnheader">Place</span>
          <span role="columnheader">Player</span>
          <span role="columnheader" className="text-right">
            {scoreLabel}
          </span>
          <span role="columnheader" className="text-right">
            Tries
          </span>
          <span role="columnheader" className="pl-1">
            Progress
          </span>
        </div>
        {racers.map((r) => {
          const isOpen = openId === r.id;
          return (
            <div key={r.id} role="rowgroup">
              <button
                type="button"
                role="row"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? "none" : r.id)}
                className={`grid w-full items-center gap-2 rounded-xl px-3 text-left grid-cols-[2.2rem_1fr_auto_2.5rem_auto] ${
                  big ? "py-3 text-2xl" : "py-2"
                } ${r.place === 1 ? "border-accent/80 bg-accent/10 border-2" : "border border-white/10 bg-white/5"} ${
                  r.id === meId ? "ring-2 ring-sky-400/60" : ""
                }`}
              >
                <PlaceBadge place={r.place} big={big} />
                <span className="flex min-w-0 items-center gap-2 font-semibold">
                  <span className={big ? "text-3xl" : "text-xl"} aria-hidden>
                    {pieceEmoji(r.piece)}
                  </span>
                  <span className="truncate">{r.name}</span>
                </span>
                <span className="text-right font-bold tabular-nums">{formatScore(state.scoring, r.score).replace(/ tries?$/, "")}</span>
                <span className="text-right tabular-nums">{r.attempts}</span>
                <span className="flex items-center gap-1 pl-1">
                  <Progress r={r} big={big} />
                  <span className={`text-muted transition ${isOpen ? "rotate-90" : ""}`} aria-hidden>
                    ›
                  </span>
                </span>
              </button>
              {isOpen && <Breakdown r={r} state={state} big={big} />}
            </div>
          );
        })}
      </div>

      <FastestHurdle state={state} big={big} />
    </section>
  );
}

function Sparks({ flip }: { flip?: boolean }) {
  return (
    <svg width="26" height="30" viewBox="0 0 26 30" aria-hidden style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <g stroke="#f4c14f" strokeWidth="3.5" strokeLinecap="round">
        <path d="M18 4 L23 9" />
        <path d="M4 15 L14 15" />
        <path d="M18 26 L23 21" />
      </g>
    </svg>
  );
}

function Avatar({ piece, tone, size }: { piece: string; tone: "gold" | "silver" | "bronze" | "plain"; size: number }) {
  const ring = { gold: "#f4c14f", silver: "#c9d3ea", bronze: "#e08a4f", plain: "rgba(255,255,255,0.2)" }[tone];
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-2xl bg-[#121a38]"
      style={{ width: size, height: size, border: `3px solid ${ring}`, boxShadow: tone === "gold" ? `0 0 18px ${ring}66` : undefined }}
      aria-hidden
    >
      <span style={{ fontSize: size * 0.62, lineHeight: 1 }}>{pieceEmoji(piece)}</span>
    </div>
  );
}

function Stat({ icon, children, big }: { icon: string; children: React.ReactNode; big?: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 font-bold tabular-nums ${big ? "text-3xl" : "text-lg"}`}>
      <span aria-hidden>{icon}</span>
      {children}
    </span>
  );
}

function LeaderCard({ r, second, state, big, isMe }: { r: RacerDTO; second?: RacerDTO; state: GameStateDTO; big: boolean; isMe: boolean }) {
  const lead = second ? second.score - r.score : 0;
  const leadText =
    !second || lead <= 0 ? null : state.scoring === "tries" ? `Leading by ${lead} ${lead === 1 ? "try" : "tries"}` : `Leading by ${formatMs(lead)}`;
  return (
    <div
      className="relative flex items-center gap-4 rounded-3xl border-2 border-[#f4c14f] bg-gradient-to-br from-[#3a3420]/70 via-[#1b2142] to-[#1b2142] p-4 shadow-[0_0_30px_rgba(244,193,79,0.35)]"
      aria-label={`${r.name} is in first place`}
    >
      <span className={big ? "text-8xl" : "text-5xl"} aria-hidden>
        🏆
      </span>
      <Avatar piece={r.piece} tone="gold" size={big ? 110 : 68} />
      <div className="min-w-0 flex-1">
        <div className={`font-display truncate font-bold ${big ? "text-5xl" : "text-2xl"}`}>
          {r.name}
          {isMe && <span className="text-muted ml-2 text-sm font-normal">(you)</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {state.scoring !== "tries" && <Stat icon="⏱" big={big}>{formatMs(state.scoring === "triesTime" ? r.score : r.totalMs)}</Stat>}
          <Stat icon="🎯" big={big}>
            {r.attempts} {r.attempts === 1 ? "try" : "tries"}
          </Stat>
        </div>
        {leadText && (
          <div className={`mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-300/60 bg-emerald-600/80 px-3 py-1 font-bold whitespace-nowrap ${big ? "text-2xl" : "text-xs"}`}>
            ⚡ {leadText}
          </div>
        )}
      </div>
      <div
        className={`absolute -top-2 right-3 flex flex-col items-center rounded-b-lg bg-gradient-to-b from-[#ffd977] to-[#e0a419] px-2 pt-1 pb-2 font-black text-[#3a2600] shadow ${big ? "text-3xl" : "text-lg"}`}
        aria-hidden
      >
        <span className="text-xs leading-none">👑</span>1ST
      </div>
    </div>
  );
}

function PodiumCard({ r, state, n, gap, big, isMe }: { r: RacerDTO; state: GameStateDTO; n: number; gap: string; big: boolean; isMe: boolean }) {
  const silver = n === 2;
  return (
    <div
      className={`relative flex items-center gap-3 rounded-2xl border-2 p-3 pt-4 ${
        silver ? "border-[#8fa3d6]/70 bg-[#1c2a52]/70" : "border-[#c9774a]/70 bg-[#3a2420]/50"
      }`}
    >
      <span
        className={`absolute -top-2 left-3 rounded-md px-2 font-black ${silver ? "bg-[#c9d3ea] text-[#1b2340]" : "bg-[#e08a4f] text-[#2a1200]"} ${big ? "text-2xl" : "text-base"}`}
        aria-label={`${n === 2 ? "Second" : "Third"} place`}
      >
        {n}
      </span>
      <Avatar piece={r.piece} tone={silver ? "silver" : "bronze"} size={big ? 84 : 52} />
      <div className="min-w-0">
        <div className={`font-display truncate font-bold ${big ? "text-3xl" : "text-base"}`}>
          {r.name}
          {isMe && <span className="text-muted ml-1 text-xs font-normal">(you)</span>}
        </div>
        {state.scoring !== "tries" && (
          <div className={`tabular-nums ${big ? "text-2xl" : "text-sm"}`}>⏱ {formatMs(state.scoring === "triesTime" ? r.score : r.totalMs)}</div>
        )}
        <div className={`tabular-nums ${big ? "text-2xl" : "text-sm"}`}>
          🎯 {r.attempts} {r.attempts === 1 ? "try" : "tries"}
        </div>
        {gap && <div className={`mt-1 inline-block rounded-full bg-white/10 px-2 font-semibold tabular-nums ${big ? "text-xl" : "text-xs"}`}>{gap}</div>}
      </div>
    </div>
  );
}

function PlaceBadge({ place, big }: { place: number | null; big: boolean }) {
  const size = big ? 40 : 28;
  if (place === 1) {
    return (
      <span className={big ? "text-4xl" : "text-2xl"} aria-label="1st">
        👑
      </span>
    );
  }
  const bg = place === 2 ? "#c9d3ea" : place === 3 ? "#e08a4f" : "rgba(255,255,255,0.12)";
  const fg = place === 2 || place === 3 ? "#1b2340" : "#fff";
  return (
    <span
      className="flex items-center justify-center rounded-full font-black"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.5 }}
      aria-label={place ? `Place ${place}` : "Not placed"}
    >
      {place ?? "–"}
    </span>
  );
}

function Progress({ r, big }: { r: RacerDTO; big: boolean }) {
  const s = big ? 26 : 18;
  return (
    <span className="flex gap-1" aria-label={`${r.hurdlesDone} of ${HURDLE_COUNT} hurdles done`}>
      {r.hurdles.map((h) => (
        <span
          key={h.idx}
          className="flex items-center justify-center rounded-[5px] font-black text-white"
          style={{
            width: s,
            height: s,
            fontSize: s * 0.7,
            background: h.status === "SOLVED" ? "#2fbf6c" : h.status === "MISSED" ? "#e2566a" : "transparent",
            border: h.status === "SOLVED" || h.status === "MISSED" ? "none" : "2px solid rgba(201,211,234,0.45)",
          }}
        >
          {h.status === "SOLVED" ? "✓" : h.status === "MISSED" ? "✗" : ""}
        </span>
      ))}
    </span>
  );
}

function Breakdown({ r, state, big }: { r: RacerDTO; state: GameStateDTO; big: boolean }) {
  return (
    <div className="mt-1.5 rounded-2xl border border-white/15 bg-[#17203f] p-3">
      <div className={`mb-2 flex items-center gap-2 ${big ? "text-2xl" : "text-base"}`}>
        <span aria-hidden>{pieceEmoji(r.piece)}</span>
        <b>{r.name}</b>
        <span className="text-muted">— Round breakdown</span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {r.hurdles.map((h) => {
          const word = h.word ?? state.roundWords[h.idx];
          return (
            <div key={h.idx} className="rounded-xl border border-white/15 bg-white/5 px-1 py-2 text-center">
              <div className={`text-muted ${big ? "text-lg" : "text-[11px]"}`}>{h.idx === HURDLE_COUNT - 1 ? "Final" : `#${h.idx + 1}`}</div>
              <div className={`font-bold tracking-wide ${big ? "text-xl" : "text-[11px]"}`}>{word ?? "?????"}</div>
              {h.status === "SOLVED" ? (
                <>
                  <div className={`font-bold tabular-nums ${big ? "text-2xl" : "text-sm"}`}>{formatMs(h.ms ?? 0)}</div>
                  <div className={`text-muted ${big ? "text-base" : "text-[11px]"}`}>
                    {h.attempts} {h.attempts === 1 ? "try" : "tries"}
                  </div>
                </>
              ) : h.status === "MISSED" ? (
                <div className={`text-bad font-bold ${big ? "text-2xl" : "text-sm"}`}>missed</div>
              ) : (
                <div className={`text-muted ${big ? "text-lg" : "text-xs"}`}>{h.status === "ACTIVE" ? "playing" : "–"}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FastestHurdle({ state, big }: { state: GameStateDTO; big: boolean }) {
  let best: { r: RacerDTO; idx: number; ms: number } | null = null;
  for (const r of state.racers) {
    if (!r.racing) continue;
    for (const h of r.hurdles) {
      if (h.status === "SOLVED" && h.ms !== null && (!best || h.ms < best.ms)) best = { r, idx: h.idx, ms: h.ms };
    }
  }
  if (!best) return null;
  const word = best.r.hurdles[best.idx].word ?? state.roundWords[best.idx];
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-white/15 bg-[#17203f] px-4 py-3 ${big ? "text-2xl" : "text-sm"}`}>
      <span className={big ? "text-4xl" : "text-2xl"} aria-hidden>
        ⚡
      </span>
      <span className="font-semibold">Fastest hurdle</span>
      <span className="ml-auto text-right">
        <b>
          {best.r.name} — {formatMs(best.ms)}
        </b>
        <span className="text-muted block">
          ({best.idx === HURDLE_COUNT - 1 ? "Final" : `Hurdle ${best.idx + 1}`}
          {word ? `: ${word}` : ""})
        </span>
      </span>
    </div>
  );
}
