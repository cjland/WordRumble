"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Logo, Piece } from "@/components/ui";
import { useGameState } from "@/hooks/useGameState";

const PHONE_W = 390;
const PHONE_H = 844;

/** Host-only: every demo player's phone, live and read-only, side by side. */
export default function WatchBots() {
  const { code } = useParams<{ code: string }>();
  const { state, error } = useGameState(`/api/games/${code}/state?view=host`);
  const [focus, setFocus] = useState<string | null>(null);

  if (error?.status === 401) {
    return (
      <main className="stage p-8">
        Please <Link href="/host" className="text-accent underline">sign in as the host</Link> first.
      </main>
    );
  }
  if (!state) return <main className="stage text-muted p-8">{error?.message ?? "Loading…"}</main>;

  const bots = state.racers.filter((r) => r.isBot);
  const shown = focus ? bots.filter((b) => b.id === focus) : bots;
  const scale = focus ? 0.9 : bots.length <= 3 ? 0.62 : 0.5;

  return (
    <main className="stage flex min-h-dvh flex-col gap-4 px-4 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={`/host/${state.code}`}>
          <Logo className="text-2xl" />
        </Link>
        <h1 className="font-display text-2xl">👀 Watching the demo players</h1>
        <Link href={`/host/${state.code}`} className="btn btn-ghost text-base">
          ← Back to host screen
        </Link>
      </div>
      <p className="text-muted text-sm">
        These are the demo players&apos; phones, live. Click a phone to make it bigger. Real players&apos; screens are never shown here.
      </p>

      {bots.length === 0 ? (
        <div className="panel p-6">
          No demo players yet. Press <b>+ Add 3 demo players</b> in the lobby on the host screen.
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-center gap-6">
          {shown.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setFocus(focus ? null : b.id)}
              className="flex flex-col items-center gap-2 text-left"
              aria-label={focus ? `Show all demo players` : `Make ${b.name}'s phone bigger`}
            >
              <span className="font-display flex items-center gap-2 text-xl">
                <Piece id={b.piece} size={24} /> {b.name}
                {b.place && state.phase !== "LOBBY" && <span className="text-muted text-sm">· place {b.place}</span>}
              </span>
              <div
                className="overflow-hidden rounded-[28px] border-[6px] border-[#2b3358] bg-black shadow-2xl"
                style={{ width: PHONE_W * scale + 12, height: PHONE_H * scale + 12 }}
              >
                <iframe
                  title={`${b.name}'s phone`}
                  src={`/play/${state.code}?watch=${b.id}`}
                  style={{
                    width: PHONE_W,
                    height: PHONE_H,
                    border: 0,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                    pointerEvents: "none",
                  }}
                />
              </div>
            </button>
          ))}
        </div>
      )}
    </main>
  );
}
