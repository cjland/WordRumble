"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { MyMatchups } from "@/components/MyMatchups";
import { CrossedFlags, Flag, Logo } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";
import type { Scoring } from "@/lib/rules";

type GameRow = { code: string; title: string; phase: string; createdAt: string; players: number };

export default function HostPage() {
  const [host, setHost] = useState<boolean | null>(null);
  const [tab, setTab] = useState<"races" | "matchups" | "history">("races");
  useEffect(() => {
    api<{ host: boolean }>("/api/host/me").then((r) => setHost(r.host)).catch(() => setHost(false));
  }, []);
  return (
    <main className="stage mx-auto flex min-h-dvh max-w-3xl flex-col gap-5 px-4 py-5">
      <nav className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/">
          <Logo height={52} />
        </Link>
        {host && (
          <div className="flex items-center gap-1 text-base">
            <TabButton active={tab === "races"} onClick={() => setTab("races")} icon="🏆" label="Races" />
            <TabButton active={tab === "matchups"} onClick={() => setTab("matchups")} icon="⚔️" label="Matchups" />
            <TabButton active={tab === "history"} onClick={() => setTab("history")} icon="🕘" label="History" />
            <button
              className="text-muted flex items-center gap-1.5 rounded-lg px-3 py-2 hover:text-white"
              onClick={async () => {
                await api("/api/host/logout", { method: "POST" });
                setHost(false);
              }}
            >
              <span aria-hidden>👤</span> Sign out
            </button>
          </div>
        )}
      </nav>
      {host === null ? (
        <p className="text-muted">Loading…</p>
      ) : !host ? (
        <Login onDone={() => setHost(true)} />
      ) : tab === "races" ? (
        <>
          <OpenRaces />
          <CreateRace />
          <MyMatchups title="Continue a matchup" />
        </>
      ) : tab === "matchups" ? (
        <MyMatchups all title="All matchups" />
      ) : (
        <History />
      )}
    </main>
  );
}

function TabButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: string; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-1.5 border-b-[3px] px-3 py-2 font-semibold ${active ? "border-accent text-white" : "text-muted border-transparent hover:text-white"}`}
    >
      <span aria-hidden>{icon}</span> {label}
    </button>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="panel flex flex-col gap-4 p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await api("/api/host/login", { method: "POST", body: { password } });
          onDone();
        } catch (err) {
          setError(err instanceof ApiClientError ? err.message : "Couldn't sign in.");
        }
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="host-password" className="font-display text-2xl">
          Host password
        </label>
        <div className="relative">
          <input
            id="host-password"
            className="input pr-24"
            type={show ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-pressed={show}
            aria-controls="host-password"
            className="text-muted absolute top-1/2 right-2 -translate-y-1/2 rounded-lg px-3 py-2 text-sm font-semibold hover:bg-white/10 hover:text-white"
          >
            {show ? "🙈 Hide" : "👁 Show"}
          </button>
        </div>
      </div>
      {error && <p className="text-bad">{error}</p>}
      <button className="btn btn-primary" disabled={!password}>
        Sign in
      </button>
    </form>
  );
}

/** A big choice tile with an icon, used for the setup options. */
function Choice({
  checked,
  onSelect,
  icon,
  title,
  sub,
  name,
}: {
  checked: boolean;
  onSelect: () => void;
  icon: string;
  title: string;
  sub?: string;
  name: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 transition ${
        checked ? "border-sky-400 bg-sky-400/10 shadow-[0_0_18px_rgba(56,189,248,0.25)]" : "border-white/15 bg-white/[0.03] hover:border-white/30"
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      <span className="text-3xl" aria-hidden>
        {icon}
      </span>
      <span className="flex-1">
        <span className="block font-semibold">{title}</span>
        {sub && <span className="text-muted block text-sm">{sub}</span>}
      </span>
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-sm font-black ${checked ? "border-sky-400 bg-sky-400 text-[#0b1028]" : "border-white/40"}`}
        aria-hidden
      >
        {checked ? "✓" : ""}
      </span>
    </label>
  );
}

function CreateRace() {
  const router = useRouter();
  const [title, setTitle] = useState("Word Rumble");
  const [penalty, setPenalty] = useState(60);
  const [wordMode, setWordMode] = useState<"same" | "different" | "custom">("same");
  const custom = wordMode === "custom";
  const [blankKey, setBlankKey] = useState(false);
  const [words, setWords] = useState(["", "", "", "", ""]);
  const [scoring, setScoring] = useState<Scoring>("tries");
  const [secondsPerTry, setSecondsPerTry] = useState(10);
  const [phonesOnly, setPhonesOnly] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ code: string; emailed: boolean }>("/api/games", {
        method: "POST",
        body: {
          title,
          penaltySeconds: penalty,
          words: custom ? words : null,
          scoring,
          secondsPerTry,
          blankKey,
          sameWords: wordMode !== "different",
        },
      });
      if (!phonesOnly || custom) {
        router.push(`/host/${r.code}`);
        return;
      }
      // Just phones: the host plays on this phone. If this phone already knows its player, join
      // straight away and go to the lobby; otherwise ask for a name once.
      const me = await api<{ me: { name: string; piece: string } | null }>("/api/me/matchups").catch(() => ({ me: null }));
      if (me.me) {
        await api(`/api/games/${r.code}/join`, { method: "POST", body: { name: me.me.name, piece: me.me.piece } });
        router.push(`/play/${r.code}`);
      } else {
        router.push(`/join/${r.code}`);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't create the race.");
      setBusy(false);
    }
  };

  return (
    <form className="panel relative flex flex-col gap-5 overflow-hidden rounded-3xl p-5 sm:p-7" onSubmit={create}>
      <div className="pointer-events-none absolute top-3 right-4 drop-shadow-[0_0_22px_rgba(244,193,79,0.5)]">
        <CrossedFlags size={96} />
      </div>
      <div>
        <h1 className="font-display text-4xl font-bold">Create a New Race</h1>
        <p className="text-muted">Set up a Word Rumble challenge for your family and friends.</p>
      </div>

      <div className={`grid gap-4 ${scoring === "tries" ? "" : "sm:grid-cols-[1.4fr_1fr]"}`}>
        <label className="flex flex-col gap-1.5">
          <span className="font-semibold">Race title</span>
          <input className="input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {/* A miss already costs tries (all rows + 1), so the time penalty only matters when time counts. */}
        <label className={`flex-col gap-1.5 ${scoring === "tries" ? "hidden" : "flex"}`}>
          <span className="font-semibold" title="Added to your time when you run out of tries on a hurdle">
            Missed hurdle penalty ⓘ
          </span>
          <select className="input" value={penalty} onChange={(e) => setPenalty(Number(e.target.value))}>
            {[0, 30, 60, 90, 120, 180].map((s) => (
              <option key={s} value={s} className="bg-[#18214a]">
                {s === 0 ? "No penalty" : `+${s} seconds`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-semibold">How are you playing?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice name="mode" checked={phonesOnly} onSelect={() => setPhonesOnly(true)} icon="📱" title="Just phones" sub="I'm playing on this phone too" />
          <Choice name="mode" checked={!phonesOnly} onSelect={() => setPhonesOnly(false)} icon="📺" title="With a TV" sub="This screen runs the game" />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-semibold">Winner is decided by</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <Choice name="scoring" checked={scoring === "time"} onSelect={() => setScoring("time")} icon="⏱" title="Fastest time" sub="Fewer tries breaks a tie" />
          <Choice name="scoring" checked={scoring === "tries"} onSelect={() => setScoring("tries")} icon="🎯" title="Fewest tries" sub="Time breaks a tie" />
          <Choice name="scoring" checked={scoring === "triesTime"} onSelect={() => setScoring("triesTime")} icon="⚖️" title="Tries + time" sub={`Each try adds ${secondsPerTry}s`} />
        </div>
        {scoring === "triesTime" && (
          <label className="mt-1 flex items-center gap-3">
            <span>Each try adds</span>
            <select className="input w-auto" value={secondsPerTry} onChange={(e) => setSecondsPerTry(Number(e.target.value))}>
              {[5, 10, 15, 20, 30, 45, 60].map((s) => (
                <option key={s} value={s} className="bg-[#18214a]">
                  {s} seconds
                </option>
              ))}
            </select>
          </label>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-semibold">Words</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <Choice name="words" checked={wordMode === "same"} onSelect={() => setWordMode("same")} icon="🎲" title="Same words" sub="Everyone gets the same 5" />
          <Choice name="words" checked={wordMode === "different"} onSelect={() => setWordMode("different")} icon="🔀" title="Different words" sub="Each player gets their own 5" />
          <Choice name="words" checked={wordMode === "custom"} onSelect={() => setWordMode("custom")} icon="✏️" title="I'll type the 5 words" sub="(then don't play)" />
        </div>
        {custom && (
          <div className="mt-2 grid grid-cols-5 gap-2">
            {words.map((w, i) => (
              <input
                key={i}
                aria-label={`Word ${i + 1}`}
                className="input px-1 text-center font-mono tracking-widest uppercase"
                maxLength={5}
                value={w}
                onChange={(e) => setWords((ws) => ws.map((x, j) => (j === i ? e.target.value.replace(/[^a-z]/gi, "") : x)))}
              />
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-semibold">BLANK key</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice name="blank" checked={blankKey} onSelect={() => setBlankKey(true)} icon="⬜" title="On" sub="Skip a square or tap one to place letters" />
          <Choice name="blank" checked={!blankKey} onSelect={() => setBlankKey(false)} icon="⌨️" title="Off" sub="Type letters in order" />
        </div>
      </fieldset>

      {error && <p className="text-bad">{error}</p>}
      <button className="btn btn-primary py-4 text-2xl" disabled={busy}>
        <Flag size={24} /> Create race
      </button>
    </form>
  );
}

/** Races still in their lobby or running: jump back to the host screen or play. */
function OpenRaces() {
  const [games, setGames] = useState<GameRow[]>([]);
  const load = useCallback(() => {
    api<{ games: GameRow[] }>("/api/games")
      .then((r) => setGames(r.games.filter((g) => g.phase === "LOBBY" || g.phase === "RACING").slice(0, 8)))
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  const close = async (g: GameRow) => {
    const what = g.phase === "RACING" ? "End this race now? Results so far are kept." : "Close this race? Anyone who joined will see it was closed.";
    if (!confirm(what)) return;
    await api(`/api/games/${g.code}/action`, { method: "POST", body: { action: "close" } }).catch(() => {});
    load();
  };
  if (!games.length) return null;
  return (
    <section className="panel rounded-3xl p-5" aria-label="Your open races">
      <h2 className="font-display mb-2 text-2xl font-bold">🏃 Your open races</h2>
      <ul className="flex flex-col gap-2">
        {games.map((g) => (
          <li key={g.code} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/5 px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="font-mono font-bold">{g.code}</span> · <span className="font-semibold">{g.title}</span>
              <span className="text-muted block text-sm">
                {g.phase === "RACING" ? "racing now" : "in the lobby"} · {g.players} {g.players === 1 ? "player" : "players"}
              </span>
            </span>
            <Link href={`/host/${g.code}`} className="btn btn-ghost min-h-10 px-3 py-1 text-sm">
              🖥 Host screen
            </Link>
            <Link href={`/join/${g.code}`} className="btn btn-go min-h-10 px-3 py-1 text-sm">
              📱 Play
            </Link>
            <button type="button" className="btn btn-danger min-h-10 px-3 py-1 text-sm" onClick={() => close(g)} aria-label={`Close race ${g.code}`}>
              ✕ Close
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function History() {
  const [games, setGames] = useState<GameRow[] | null>(null);
  const load = useCallback(() => {
    api<{ games: GameRow[] }>("/api/games").then((r) => setGames(r.games)).catch(() => setGames([]));
  }, []);
  useEffect(load, [load]);
  return (
    <section className="panel rounded-3xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="font-display text-3xl font-bold">Race history</h1>
        <button
          className="text-muted text-sm underline"
          onClick={async () => {
            await api("/api/host/cleanup", { method: "POST" });
            load();
          }}
        >
          Delete expired data
        </button>
      </div>
      {games === null ? (
        <p className="text-muted">Loading…</p>
      ) : games.length === 0 ? (
        <p className="text-muted">No races yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {games.map((g) => (
            <li key={g.code} className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
              <span className="text-xl" aria-hidden>
                {g.phase === "FINISHED" ? "🏆" : g.phase === "RACING" ? "🏃" : g.phase === "CANCELLED" ? "🚪" : "⏳"}
              </span>
              <Link href={`/host/${g.code}`} className="min-w-0 flex-1">
                <span className="font-mono font-bold">{g.code}</span> · <span className="font-semibold">{g.title}</span>
                <span className="text-muted block text-sm">
                  {g.phase === "FINISHED" ? "finished" : g.phase === "RACING" ? "racing now" : g.phase === "CANCELLED" ? "closed" : "in the lobby"} · {g.players}{" "}
                  {g.players === 1 ? "player" : "players"} · {new Date(g.createdAt).toLocaleString()}
                </span>
              </Link>
              <button
                className="text-bad text-sm underline"
                onClick={async () => {
                  if (!confirm(`Delete race ${g.code}? This can't be undone.`)) return;
                  await api(`/api/games/${g.code}`, { method: "DELETE" });
                  load();
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
