"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiClientError } from "@/lib/client/api";
import { ago } from "@/lib/matchupStats";
import { pieceEmoji } from "@/lib/pieces";

type Item = { code: string; name: string; lastPlayedAt: string; races: number; wins: { name: string; piece: string; wins: number }[] };

/**
 * "Your matchups": the people this phone has raced, with the score, a Continue button (new race
 * with the same people and settings) and the stats link. `all` lists every matchup (host).
 */
export function MyMatchups({ all = false, title = "Your matchups" }: { all?: boolean; title?: string }) {
  const router = useRouter();
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    api<{ matchups: Item[] }>(`/api/me/matchups${all ? "?all=1" : ""}`)
      .then((r) => setItems(r.matchups))
      .catch(() => setItems([]));
  }, [all]);
  if (!items || (items.length === 0 && !all)) return null;

  const cont = async (code: string) => {
    setBusy(code);
    setMsg(null);
    try {
      const r = await api<{ code: string }>(`/api/m/${code}/race`, { method: "POST" });
      router.push(`/play/${r.code}`);
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : "Couldn't start the race.");
      setBusy(null);
    }
  };

  return (
    <section className="panel w-full rounded-3xl p-5" aria-label={title}>
      <h2 className="font-display mb-3 text-2xl font-bold">⚔️ {title}</h2>
      {items.length === 0 ? (
        <p className="text-muted">
          No matchups yet. When the same people finish a race together, it shows up here with its stats.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((m) => (
            <li key={m.code} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/5 px-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{m.name}</div>
                <div className="text-sm">
                  {m.wins.map((w, i) => (
                    <span key={w.name}>
                      {i > 0 && <span className="text-muted"> – </span>}
                      {pieceEmoji(w.piece)} <b className="tabular-nums">{w.wins}</b>
                    </span>
                  ))}
                  <span className="text-muted">
                    {" "}
                    · {m.races} {m.races === 1 ? "race" : "races"} · {ago(m.lastPlayedAt)}
                  </span>
                </div>
              </div>
              <Link href={`/m/${m.code}`} className="btn btn-ghost min-h-10 px-4 py-1 text-sm">
                📊 Stats
              </Link>
              {!all && (
                <button type="button" className="btn btn-go min-h-10 px-4 py-1 text-sm" disabled={busy !== null} onClick={() => cont(m.code)}>
                  ▶ Continue
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {msg && <p className="text-bad mt-2 text-sm">{msg}</p>}
    </section>
  );
}
