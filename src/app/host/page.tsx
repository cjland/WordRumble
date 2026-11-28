"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Logo } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";

type GameRow = { code: string; title: string; phase: string; createdAt: string; players: number };

export default function HostPage() {
  const [host, setHost] = useState<boolean | null>(null);
  useEffect(() => {
    api<{ host: boolean }>("/api/host/me").then((r) => setHost(r.host)).catch(() => setHost(false));
  }, []);
  return (
    <main className="stage mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 px-5 py-8">
      <div className="flex items-center justify-between">
        <Link href="/">
          <Logo className="text-3xl" />
        </Link>
        {host && (
          <button
            className="text-muted text-sm underline"
            onClick={async () => {
              await api("/api/host/logout", { method: "POST" });
              setHost(false);
            }}
          >
            Sign out
          </button>
        )}
      </div>
      {host === null ? <p className="text-muted">Loading…</p> : host ? <Dashboard /> : <Login onDone={() => setHost(true)} />}
    </main>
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

function Dashboard() {
  const router = useRouter();
  const [title, setTitle] = useState("Word Rumble");
  const [penalty, setPenalty] = useState(60);
  const [custom, setCustom] = useState(false);
  const [words, setWords] = useState(["", "", "", "", ""]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [games, setGames] = useState<GameRow[]>([]);

  const load = useCallback(() => {
    api<{ games: GameRow[] }>("/api/games").then((r) => setGames(r.games)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ code: string }>("/api/games", {
        method: "POST",
        body: { title, penaltySeconds: penalty, words: custom ? words : null },
      });
      router.push(`/host/${r.code}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't create the game.");
      setBusy(false);
    }
  };

  return (
    <>
      <form className="panel flex flex-col gap-5 p-6" onSubmit={create}>
        <h1 className="font-display text-3xl font-bold">New race</h1>
        <label className="flex flex-col gap-2">
          <span>Title (shown on the TV)</span>
          <input className="input" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="flex flex-col gap-2">
          <span>Penalty for a missed hurdle</span>
          <select className="input" value={penalty} onChange={(e) => setPenalty(Number(e.target.value))}>
            {[0, 30, 60, 90, 120, 180].map((s) => (
              <option key={s} value={s} className="bg-[#18214a]">
                {s === 0 ? "No penalty" : `+${s} seconds`}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2">Words</legend>
          <label className="flex items-center gap-2">
            <input type="radio" checked={!custom} onChange={() => setCustom(false)} /> Pick 5 random words for me
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={custom} onChange={() => setCustom(true)} /> I&apos;ll type the 5 words (then don&apos;t play!)
          </label>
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
        {error && <p className="text-bad">{error}</p>}
        <button className="btn btn-primary text-xl" disabled={busy}>
          Create race
        </button>
      </form>

      {games.length > 0 && (
        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl">Recent races</h2>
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
          <ul className="flex flex-col gap-2">
            {games.map((g) => (
              <li key={g.code} className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-2">
                <Link href={`/host/${g.code}`} className="flex-1">
                  <span className="font-mono font-bold">{g.code}</span> · {g.title}
                  <span className="text-muted ml-2 text-sm">
                    {g.phase.toLowerCase()} · {g.players} players · {new Date(g.createdAt).toLocaleString()}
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
        </section>
      )}
    </>
  );
}
