"use client";

import type { GameStateDTO, RacerDTO } from "@/lib/dto";
import { pieceEmoji } from "@/lib/pieces";
import { HURDLE_COUNT, formatMs, formatScore } from "@/lib/rules";
import { Flag, HurdleIcon } from "./ui";

/**
 * End of the race: hurdle row, "You Won!" (or the winner's name), the winner's total, podium
 * cards and the per-hurdle table with each hurdle's word.
 */
export function FinalResults({ state, meId, big = false, wide = false }: { state: GameStateDTO; meId?: string; big?: boolean; wide?: boolean }) {
  const racers = state.racers.filter((r) => r.racing);
  const winner = racers[0];
  const me = racers.find((r) => r.id === meId);
  const iWon = Boolean(me && me.place === 1);
  const nobody = racers.every((r) => r.hurdlesDone === 0);
  const headline = nobody ? "Race ended — nobody wins!" : iWon ? "You Won!" : `${winner?.name ?? "Nobody"} wins!`;
  const hero = me ?? winner;
  const podium = [racers.find((r) => r.place === 2), racers.find((r) => r.place === 1), racers.find((r) => r.place === 3)];

  return (
    <section className={`panel mx-auto flex w-full flex-col items-center gap-5 ${big ? "max-w-6xl p-8" : wide ? "max-w-4xl p-5" : "max-w-xl px-2 py-4 sm:p-4"}`}>
      <div className="flex gap-2" aria-hidden>
        {Array.from({ length: HURDLE_COUNT }, (_, i) => (
          <HurdleIcon
            key={i}
            status={hero?.hurdles[i]?.status === "SOLVED" || hero?.hurdles[i]?.status === "MISSED" ? hero.hurdles[i].status : "PENDING"}
            final={i === HURDLE_COUNT - 1}
            number={i + 1}
            size={big ? 72 : 50}
          />
        ))}
      </div>
      <h2 className={`font-display flex items-center gap-3 font-bold ${big ? "text-7xl" : "text-4xl"}`}>
        {!nobody && <Confetti />} {headline} {nobody ? null : iWon || !me ? "🏆" : <Flag size={big ? 56 : 32} />} {!nobody && <Confetti flip />}
      </h2>
      {hero && hero.hurdlesDone > 0 && (
        <div className={`flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-4 py-1.5 ${big ? "text-3xl" : "text-lg"}`}>
          <span aria-hidden>{hero.place === 1 ? "🥇" : hero.place === 2 ? "🥈" : hero.place === 3 ? "🥉" : "🏅"}</span>
          {me && <span className="text-muted">{me.place ? `${ordinalWord(me.place)} ·` : ""}</span>}
          <b className="tabular-nums">{state.scoring === "tries" ? tries(hero.attempts) : formatMs(hero.score)}</b>
          <span className="text-muted">{state.scoring === "tries" ? `· ${formatMs(hero.totalMs)}` : `${state.scoring === "triesTime" ? "score" : "total"} · ${tries(hero.attempts)}`}</span>
        </div>
      )}

      {!nobody && (
        <div className="flex w-full items-end justify-center gap-3">
          {podium.map((r, i) =>
            r ? <PodiumCard key={r.id} r={r} state={state} big={big} tall={i === 1} isMe={r.id === meId} /> : <div key={i} className="flex-1" />,
          )}
        </div>
      )}

      <div className={`w-full overflow-hidden rounded-2xl border border-white/10 bg-[#141c3b] ${big ? "p-2" : "p-1"}`}>
        <table className={`w-full table-fixed border-separate border-spacing-y-1.5 ${big ? "text-2xl" : "text-[11px] sm:text-sm"}`}>
          <colgroup>
            {big && <col style={{ width: "6%" }} />}
            <col style={{ width: big ? "22%" : "26%" }} />
            {Array.from({ length: HURDLE_COUNT }, (_, i) => (
              <col key={i} style={{ width: big ? "10%" : "11.5%" }} />
            ))}
            <col style={{ width: big ? "12%" : "16.5%" }} />
            {big && <col style={{ width: "10%" }} />}
          </colgroup>
          <thead className="text-muted">
            <tr>
              {big && <th className="px-2 text-left font-semibold">#</th>}
              <th className="px-2 text-left font-semibold">Player</th>
              {Array.from({ length: HURDLE_COUNT }, (_, i) => (
                <th key={i} className={`${big ? "px-1.5" : "px-0.5 sm:px-1.5"} text-center font-semibold`}>
                  #{i + 1}
                  <div className={`truncate font-bold text-white/80 ${big ? "tracking-wide" : "text-[10px] sm:text-xs"}`}>{state.roundWords[i] ?? ""}</div>
                </th>
              ))}
              <th className="px-1 text-right font-semibold sm:px-2">{state.scoring === "tries" ? "Time" : state.scoring === "triesTime" ? "Score" : "Total"}</th>
              {big && <th className="px-2 text-right font-semibold">Tries</th>}
            </tr>
          </thead>
          <tbody>
            {racers.map((r) => (
              <tr key={r.id} className={r.place === 1 && !nobody ? "bg-accent/10 outline-accent/70 outline-2" : "bg-white/5"}>
                {big && <td className="rounded-l-xl px-2 py-2">{nobody ? "–" : medal(r.place)}</td>}
                <td className={`${big ? "px-2" : "rounded-l-xl px-1"} truncate py-2 whitespace-nowrap`} title={r.name}>
                  {!big && !nobody && <span className="mr-0.5">{medal(r.place)}</span>}
                  <span className={big ? "mr-1.5" : "mr-0.5"} aria-hidden>
                    {pieceEmoji(r.piece)}
                  </span>
                  <b>{r.name}</b>
                  {!r.finished && (
                    <span className="text-muted block text-[10px] sm:text-xs" title="Didn't finish">
                      didn&apos;t finish
                    </span>
                  )}
                </td>
                {r.hurdles.map((h) => (
                  <td key={h.idx} className={`${big ? "px-1.5" : "px-0.5 sm:px-1.5"} py-2 text-center tabular-nums`}>
                    {h.status === "SOLVED" ? formatMs(h.ms ?? 0) : h.status === "MISSED" ? <span className="text-bad font-bold">{big ? "missed" : "✗"}</span> : "–"}
                    {!state.sameWords && h.word && (
                      <span className={`text-muted block truncate font-bold ${big ? "text-base" : "text-[9px] sm:text-[11px]"}`}>{h.word}</span>
                    )}
                  </td>
                ))}
                <td className={`${big ? "" : "rounded-r-xl"} px-1 py-2 text-right font-bold tabular-nums sm:px-2 ${r.place === 1 ? "text-accent" : ""}`}>
                  {r.hurdlesDone === 0 ? "–" : state.scoring === "tries" ? formatMs(r.totalMs) : formatMs(r.score)}
                  {!big && <span className="text-muted block text-[10px] font-normal">{tries(r.attempts)}</span>}
                </td>
                {big && (
                  <td className={`rounded-r-xl px-2 py-2 text-right font-bold tabular-nums ${state.scoring === "tries" && r.place === 1 ? "text-accent" : ""}`}>
                    {r.attempts}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function medal(place: number | null) {
  return place === 1 ? "🥇" : place === 2 ? "🥈" : place === 3 ? "🥉" : place;
}

function tries(n: number) {
  return `${n} ${n === 1 ? "try" : "tries"}`;
}

function ordinalWord(n: number) {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

function PodiumCard({ r, state, big, tall, isMe }: { r: RacerDTO; state: GameStateDTO; big: boolean; tall: boolean; isMe: boolean }) {
  const tone =
    r.place === 1
      ? "border-[#f4c14f] bg-gradient-to-b from-[#6b5410]/80 to-[#2b2410]/80 shadow-[0_0_34px_rgba(244,193,79,0.45)]"
      : r.place === 2
        ? "border-[#8fa3d6]/80 bg-gradient-to-b from-[#2a3c6e]/80 to-[#1a2448]/80"
        : "border-[#c9774a]/80 bg-gradient-to-b from-[#5a3020]/70 to-[#2c1a18]/70";
  const pill = r.place === 1 ? "bg-[#f4c14f] text-[#3a2600]" : r.place === 2 ? "bg-[#c9d3ea] text-[#1b2340]" : "bg-[#e08a4f] text-[#2a1200]";
  const av = big ? (tall ? 110 : 84) : tall ? 64 : 52;
  return (
    <div className={`relative flex min-w-0 flex-1 flex-col items-center rounded-3xl border-2 px-2 pb-3 text-center ${tone}`} style={{ paddingTop: av * 0.55, marginTop: av * 0.55 }}>
      <div className="absolute flex flex-col items-center" style={{ top: -av * 0.55 }}>
        {tall && (
          <span className={`absolute ${big ? "text-5xl" : "text-3xl"}`} aria-hidden style={{ bottom: av - 8 }}>
            👑
          </span>
        )}
        <div
          className="flex items-center justify-center rounded-full border-[3px] border-white/70 bg-[#121a38]"
          style={{ width: av, height: av }}
          aria-hidden
        >
          <span style={{ fontSize: av * 0.6, lineHeight: 1 }}>{pieceEmoji(r.piece)}</span>
        </div>
      </div>
      <span className={`mt-1 rounded-full px-3 font-black ${pill} ${big ? "text-2xl" : "text-base"}`}>{ordinalWord(r.place ?? 0)}</span>
      <div className={`font-display mt-1 w-full truncate font-bold ${big ? "text-3xl" : "text-lg"}`}>
        {r.name}
        {isMe && <span className="text-muted ml-1 text-xs font-normal">(you)</span>}
      </div>
      <div className={`font-bold tabular-nums ${big ? (tall ? "text-5xl" : "text-4xl") : tall ? "text-3xl" : "text-2xl"}`}>
        {r.hurdlesDone === 0 ? "–" : state.scoring === "tries" ? r.attempts : formatMs(r.score)}
      </div>
      <div className={`text-muted ${big ? "text-xl" : "text-sm"}`}>{state.scoring === "tries" ? formatScore("time", r.totalMs) : tries(r.attempts)}</div>
    </div>
  );
}

function Confetti({ flip }: { flip?: boolean }) {
  return (
    <svg width="30" height="36" viewBox="0 0 30 36" aria-hidden style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <rect x="18" y="2" width="4" height="9" rx="2" fill="#f4c14f" transform="rotate(30 20 6)" />
      <rect x="2" y="14" width="4" height="9" rx="2" fill="#38bdf8" transform="rotate(-60 4 18)" />
      <rect x="20" y="24" width="4" height="9" rx="2" fill="#f4c14f" transform="rotate(-30 22 28)" />
      <rect x="8" y="2" width="3" height="7" rx="1.5" fill="#f472b6" transform="rotate(20 9 5)" />
    </svg>
  );
}
