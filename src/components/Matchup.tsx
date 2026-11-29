"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { ago, computeStats, headline, winnerOf, type MatchupStats, type StatsMember, type StatsRace } from "@/lib/matchupStats";
import { pieceEmoji } from "@/lib/pieces";
import { SCORING_LABEL, formatMs, type Scoring } from "@/lib/rules";

export type MatchupData = {
  code: string;
  name: string;
  scoringLast: string;
  members: StatsMember[];
  races: StatsRace[];
  activeGame: { code: string; phase: string } | null;
  me: string | null;
  canStart: boolean;
};

/** One colour per person, so their bars and dots match across the page. */
const COLORS = ["#38bdf8", "#f4c14f", "#f472b6", "#a78bfa", "#34d399", "#fb923c"];

export function useMatchup(code: string | null) {
  const [data, setData] = useState<MatchupData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    const load = () =>
      api<MatchupData>(`/api/m/${code}`)
        .then((d) => live && setData(d))
        .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load the matchup."));
    load();
    const t = setInterval(load, 8000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [code]);
  const stats = useMemo(() => (data ? computeStats(data.members, data.races) : null), [data]);
  return { data, stats, error };
}

function colorOf(data: { members: StatsMember[] }, id: string | null) {
  const i = data.members.findIndex((m) => m.profileId === id);
  return i >= 0 ? COLORS[i % COLORS.length] : "#64748b";
}

function nameOf(data: { members: StatsMember[] }, id: string | null) {
  return data.members.find((m) => m.profileId === id)?.name ?? "";
}

function pieceOf(data: { members: StatsMember[] }, id: string | null) {
  return pieceEmoji(data.members.find((m) => m.profileId === id)?.piece);
}

/** Compact card for the end of a race and the lobby: the score, the streak, and a link to all stats. */
export function MatchupCard({ code, justFinished }: { code: string; justFinished?: boolean }) {
  const { data, stats } = useMatchup(code);
  if (!data || !stats || stats.races === 0) return null;
  return (
    <section className="panel w-full max-w-md rounded-2xl p-4" aria-label="Matchup">
      <div className="flex items-center justify-between">
        <div className="text-muted text-xs tracking-wide uppercase">{justFinished ? "Matchup after this race" : "Matchup"}</div>
        <div className="text-muted text-xs">{stats.races} races</div>
      </div>
      <div className="mt-2 flex items-center justify-center gap-4">
        {stats.members.map((m, i) => (
          <div key={m.profileId} className="flex items-center gap-2">
            {i > 0 && <span className="text-muted">–</span>}
            <span className="text-2xl" aria-hidden>
              {pieceEmoji(m.piece)}
            </span>
            <span className="font-display text-4xl font-bold tabular-nums" style={{ color: colorOf(data, m.profileId) }}>
              {m.wins}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-center font-semibold">{headline(stats)}</p>
      {stats.streak && stats.streak.count >= 2 && (
        <p className="text-center text-sm">
          🔥 {nameOf(data, stats.streak.profileId)} has won {stats.streak.count} in a row
        </p>
      )}
      <Link href={`/m/${data.code}`} className="btn btn-ghost mt-3 w-full text-base">
        📊 See all matchup stats
      </Link>
    </section>
  );
}

/** The full matchup page. */
export function MatchupView({ data, stats, onStart, busy }: { data: MatchupData; stats: MatchupStats; onStart: () => void; busy: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const active = data.activeGame;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <header className="text-center">
        <h1 className="font-display text-4xl font-bold">{data.name}</h1>
        <p className="text-muted">
          {stats.races} {stats.races === 1 ? "race" : "races"}
          {stats.lastPlayedAt && ` · last played ${ago(stats.lastPlayedAt)}`}
        </p>
      </header>

      {/* Head to head */}
      <section className="panel rounded-3xl p-5" aria-label="Head to head">
        <div className="flex items-stretch justify-center gap-3">
          {stats.members.map((m, i) => (
            <div key={m.profileId} className="flex items-center gap-3">
              {i > 0 && <div className="font-display text-muted self-center text-2xl">vs</div>}
              <div
                className="flex min-w-28 flex-col items-center rounded-2xl border-2 bg-[#121a38] px-4 py-3"
                style={{ borderColor: colorOf(data, m.profileId) }}
              >
                <span className="text-5xl" aria-hidden>
                  {pieceEmoji(m.piece)}
                </span>
                <span className="font-display mt-1 font-bold">
                  {m.name}
                  {m.profileId === data.me && <span className="text-muted ml-1 text-xs font-normal">(you)</span>}
                </span>
                <span className="font-display text-6xl font-bold tabular-nums" style={{ color: colorOf(data, m.profileId) }}>
                  {m.wins}
                </span>
                <span className="text-muted text-xs">{m.wins === 1 ? "win" : "wins"}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="font-display mt-3 text-center text-2xl font-bold">{headline(stats)}</p>
        {stats.draws > 0 && (
          <p className="text-muted text-center text-sm">
            {stats.draws} {stats.draws === 1 ? "draw" : "draws"}
          </p>
        )}
        <WinBar data={data} stats={stats} />
      </section>

      {/* Continue */}
      {data.canStart && (
        <div className="flex flex-col items-center gap-1">
          {active && active.phase === "RACING" ? (
            <Link href={`/play/${active.code}`} className="btn btn-ghost w-full max-w-sm py-4 text-xl">
              🏃 Race in progress — open it
            </Link>
          ) : (
            <button type="button" className="btn btn-go w-full max-w-sm py-4 text-2xl" disabled={busy || !data.me} onClick={onStart}>
              {active ? "▶ Join the next race" : "▶ Start a new race"}
            </button>
          )}
          <p className="text-muted text-center text-sm">
            {!data.me
              ? "Open this page on a phone that's in the matchup to play."
              : active
                ? "A race is waiting in the lobby."
                : `Same settings as last time (${SCORING_LABEL[(data.scoringLast as Scoring) ?? "time"]}), new words.`}
          </p>
        </div>
      )}

      {/* Streaks */}
      <section className="panel rounded-2xl p-4" aria-label="Streaks">
        <h2 className="font-display mb-2 text-xl font-bold">🔥 Streaks</h2>
        {stats.streak ? (
          <p className="text-lg">
            <span aria-hidden>{pieceOf(data, stats.streak.profileId)}</span> <b>{nameOf(data, stats.streak.profileId)}</b>{" "}
            {stats.streak.count === 1 ? "won the last race" : `has won ${stats.streak.count} in a row`}
          </p>
        ) : (
          <p className="text-muted">{stats.races ? "The last race was a draw." : "No races yet."}</p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {stats.members.map((m) => (
            <span key={m.profileId} className="rounded-full bg-white/5 px-3 py-1 text-sm">
              Longest run: {pieceEmoji(m.piece)} {m.name} <b>{m.longestStreak}</b>
            </span>
          ))}
        </div>
        <div className="mt-3">
          <div className="text-muted mb-1 text-xs tracking-wide uppercase">Recent form (newest first)</div>
          <div className="flex flex-wrap gap-1.5">
            {stats.form.slice(0, 12).map((w, i) => (
              <span
                key={i}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-lg"
                style={{ background: w ? `${colorOf(data, w)}33` : "rgba(255,255,255,0.06)", border: `2px solid ${w ? colorOf(data, w) : "rgba(255,255,255,0.2)"}` }}
                title={w ? `${nameOf(data, w)} won` : "Draw"}
              >
                {w ? pieceOf(data, w) : "🤝"}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Last 7 days */}
      <section className="panel rounded-2xl p-4" aria-label="Last 7 days">
        <h2 className="font-display mb-2 text-xl font-bold">📅 Last 7 days</h2>
        <ul className="flex flex-col gap-1.5">
          {stats.days.map((d) => (
            <li key={d.key} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3">
              <span className={d.races ? "font-semibold" : "text-muted"}>{d.label}</span>
              <span className="flex h-5 overflow-hidden rounded-full bg-white/5" aria-hidden>
                {stats.members.map((m) =>
                  d.wins[m.profileId] ? (
                    <span key={m.profileId} style={{ width: `${(d.wins[m.profileId] / Math.max(1, d.races)) * 100}%`, background: colorOf(data, m.profileId) }} />
                  ) : null,
                )}
                {d.draws > 0 && <span style={{ width: `${(d.draws / d.races) * 100}%`, background: "rgba(255,255,255,0.25)" }} />}
              </span>
              <span className="text-right text-sm tabular-nums">
                {d.races === 0
                  ? "—"
                  : stats.members.map((m) => `${pieceEmoji(m.piece)} ${d.wins[m.profileId] ?? 0}`).join("  ") + (d.draws ? `  🤝 ${d.draws}` : "")}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Records */}
      <section className="panel rounded-2xl p-4" aria-label="Records">
        <h2 className="font-display mb-2 text-xl font-bold">🏅 Records</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Record
            icon="⚡"
            label="Fastest hurdle"
            value={stats.records.fastestHurdle ? formatMs(stats.records.fastestHurdle.ms) : "—"}
            who={stats.records.fastestHurdle ? `${pieceOf(data, stats.records.fastestHurdle.profileId)} ${nameOf(data, stats.records.fastestHurdle.profileId)}` : ""}
          />
          <Record
            icon="⏱"
            label="Fastest clean race"
            value={stats.records.bestRace ? formatMs(stats.records.bestRace.totalMs) : "—"}
            who={stats.records.bestRace ? `${pieceOf(data, stats.records.bestRace.profileId)} ${nameOf(data, stats.records.bestRace.profileId)}` : ""}
          />
          <Record
            icon="🎯"
            label="Fewest tries in a race"
            value={stats.records.fewestTries ? String(stats.records.fewestTries.tries) : "—"}
            who={stats.records.fewestTries ? `${pieceOf(data, stats.records.fewestTries.profileId)} ${nameOf(data, stats.records.fewestTries.profileId)}` : ""}
          />
        </div>
      </section>

      {/* Side by side */}
      <section className="panel rounded-2xl p-4" aria-label="Side by side">
        <h2 className="font-display mb-2 text-xl font-bold">📊 Side by side</h2>
        <table className="w-full table-fixed text-sm">
          <thead className="text-muted">
            <tr>
              <th className="w-[40%] py-1 text-left font-normal" />
              {stats.members.map((m) => (
                <th key={m.profileId} className="truncate py-1 text-right font-semibold" style={{ color: colorOf(data, m.profileId) }}>
                  {pieceEmoji(m.piece)} {m.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Wins", (m) => String(m.wins)],
                ["Win rate", (m) => `${Math.round(m.winRate * 100)}%`],
                ["Average tries per race", (m) => m.avgTries.toFixed(1)],
                ["Average time per race", (m) => (m.races ? formatMs(m.avgTotalMs) : "—")],
                ["Words solved", (m) => `${Math.round(m.solveRate * 100)}%`],
                ["Perfect races (no misses)", (m) => String(m.perfectRaces)],
                ["Longest winning run", (m) => String(m.longestStreak)],
                ["Best clean race", (m) => (m.bestTotalMs ? formatMs(m.bestTotalMs) : "—")],
                ["Fastest hurdle", (m) => (m.fastestHurdleMs ? formatMs(m.fastestHurdleMs) : "—")],
              ] as [string, (m: MatchupStats["members"][number]) => string][]
            ).map(([label, fn]) => (
              <tr key={label} className="border-t border-white/10">
                <td className="text-muted py-1.5">{label}</td>
                {stats.members.map((m) => (
                  <td key={m.profileId} className="py-1.5 text-right font-semibold tabular-nums">
                    {fn(m)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {stats.byMode.length > 1 && (
          <div className="mt-3">
            <div className="text-muted mb-1 text-xs tracking-wide uppercase">Wins by how the race was decided</div>
            <ul className="flex flex-col gap-1 text-sm">
              {stats.byMode.map((m) => (
                <li key={m.scoring} className="flex justify-between">
                  <span>
                    {SCORING_LABEL[m.scoring as Scoring] ?? m.scoring} <span className="text-muted">({m.races})</span>
                  </span>
                  <span className="tabular-nums">{stats.members.map((x) => `${pieceEmoji(x.piece)} ${m.wins[x.profileId] ?? 0}`).join("  ")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Recent races */}
      <section className="panel rounded-2xl p-4" aria-label="Recent races">
        <h2 className="font-display mb-2 text-xl font-bold">🏁 Recent races</h2>
        <ul className="flex flex-col gap-1.5">
          {data.races.slice(0, showAll ? 50 : 8).map((r) => {
            const w = winnerOf(r);
            return (
              <li key={r.gameCode} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
                <span className="text-xl" aria-hidden>
                  {w ? pieceOf(data, w) : "🤝"}
                </span>
                <span className="min-w-0 flex-1">
                  <b>{w ? `${nameOf(data, w)} won` : "Draw"}</b>
                  <span className="text-muted block truncate">
                    {new Date(r.finishedAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} ·{" "}
                    {SCORING_LABEL[r.scoring as Scoring] ?? r.scoring}
                  </span>
                </span>
                <span className="text-right text-xs tabular-nums">
                  {[...r.results]
                    .sort((a, b) => a.place - b.place)
                    .map((x) => (
                      <span key={x.profileId} className="block">
                        {pieceEmoji(x.piece)} {r.scoring === "tries" ? `${x.tries} tries` : formatMs(x.score)}
                        {r.scoring !== "tries" && <span className="text-muted"> · {x.tries}</span>}
                      </span>
                    ))}
                </span>
              </li>
            );
          })}
        </ul>
        {data.races.length > 8 && (
          <button type="button" className="text-muted mt-2 text-sm underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Show fewer" : `Show all ${data.races.length}`}
          </button>
        )}
      </section>
    </div>
  );
}

function WinBar({ data, stats }: { data: MatchupData; stats: MatchupStats }) {
  if (!stats.races) return null;
  return (
    <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-white/5" aria-hidden>
      {stats.members.map((m) => (
        <span key={m.profileId} style={{ width: `${(m.wins / stats.races) * 100}%`, background: colorOf(data, m.profileId) }} />
      ))}
      {stats.draws > 0 && <span style={{ width: `${(stats.draws / stats.races) * 100}%`, background: "rgba(255,255,255,0.25)" }} />}
    </div>
  );
}

function Record({ icon, label, value, who }: { icon: string; label: string; value: string; who: string }) {
  return (
    <div className="rounded-xl bg-white/5 p-3 text-center">
      <div className="text-2xl" aria-hidden>
        {icon}
      </div>
      <div className="font-display text-2xl font-bold tabular-nums">{value}</div>
      <div className="text-muted text-xs">{label}</div>
      {who && <div className="mt-1 text-sm">{who}</div>}
    </div>
  );
}
