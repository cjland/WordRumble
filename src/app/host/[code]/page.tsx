"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { FinalResults } from "@/components/FinalResults";
import { SharePanel } from "@/components/SharePanel";
import { Standings } from "@/components/Standings";
import { Flag, Logo, Piece, QR, RaceBoard, hurdleName, stillGoing } from "@/components/ui";
import { useGameState, useServerNow } from "@/hooks/useGameState";
import { api, ApiClientError, joinUrlFor, prettyUrl } from "@/lib/client/api";
import type { GameStateDTO } from "@/lib/dto";

export default function HostConsole() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { state, error, offsetMs, refresh } = useGameState(`/api/games/${code}/state?view=host`);
  const now = useServerNow(offsetMs, state?.phase === "RACING", 250);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ code?: string }>(`/api/games/${code}/action`, { method: "POST", body });
      refresh();
      return r;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "UNREADY_PLAYERS") {
        const n = Number(err.details?.notReady ?? 0);
        if (confirm(`${n} ${n === 1 ? "player isn't" : "players aren't"} ready. Start without them? They can watch and join the next race.`)) {
          return act({ ...body, allowUnready: true });
        }
      } else setMsg(err instanceof ApiClientError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (error?.status === 401) {
    return (
      <main className="stage p-8">
        <p>
          Please <Link href="/host" className="text-accent underline">sign in as the host</Link> first.
        </p>
      </main>
    );
  }
  if (!state || !state.host) return <main className="stage text-muted p-8">{error?.message ?? "Loading…"}</main>;

  const joinUrl = joinUrlFor(state.code);
  const displayUrl = `/display/${state.code}?key=${encodeURIComponent(state.host.displayKey)}`;
  const ready = state.racers.filter((r) => r.ready).length;

  return (
    <main className="stage mx-auto flex min-h-dvh max-w-5xl flex-col gap-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/host">
          <Logo height={50} />
        </Link>
        <div className="text-muted">
          {state.title} · <span className="font-mono font-bold text-white">{state.code}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {state.racers.some((r) => r.isBot) && (
            <a href={`/host/${state.code}/bots`} target="_blank" rel="noopener" className="btn btn-ghost text-base">
              👀 Watch demo players
            </a>
          )}
          <a href={displayUrl} target="_blank" rel="noopener" className="btn btn-ghost text-base">
            📺 Open TV display
          </a>
        </div>
      </div>
      {msg && (
        <p className="text-bad" role="alert">
          {msg}
        </p>
      )}

      {state.phase === "LOBBY" && (
        <div className="grid gap-5 md:grid-cols-[auto_1fr]">
          <div className="panel flex flex-col items-center gap-3 p-5">
            <QR url={joinUrl} size={200} />
            <div className="font-mono text-3xl font-bold tracking-widest">{state.code}</div>
            <div className="text-muted text-sm break-all">{prettyUrl(joinUrl)}</div>
            <SharePanel code={state.code} url={joinUrl} title={state.title} compact />
            <Link href={`/join/${state.code}`} className="text-muted text-sm underline">
              📱 Play on this device
            </Link>
          </div>
          <div className="panel flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">
                Players <span className="text-muted text-lg">({ready} of {state.racers.length} ready)</span>
              </h2>
              {state.host.demoTools && (
                <button className="btn btn-ghost text-sm" disabled={busy} onClick={() => act({ action: "demo" })}>
                  + Add 3 demo players
                </button>
              )}
            </div>
            {state.racers.length === 0 && <p className="text-muted">Waiting for people to scan the QR code…</p>}
            <ul className="flex flex-col gap-2">
              {state.racers.map((r) => (
                <li key={r.id} className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-2">
                  <Piece id={r.piece} size={26} />
                  <span className="flex-1 text-lg">
                    {r.name} {r.isBot && <span className="text-muted text-xs">(demo)</span>}
                  </span>
                  <span className={r.ready ? "text-good" : "text-muted"}>{r.ready ? "✓ Ready" : "Not ready"}</span>
                  <button
                    className="text-bad text-sm underline"
                    onClick={() => confirm(`Remove ${r.name}?`) && act({ action: "remove", playerId: r.id })}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <button className="btn btn-go mt-2 py-4 text-2xl" disabled={busy || ready === 0} onClick={() => act({ action: "start" })}>
              <Flag size={26} /> Start the race
            </button>
            {state.host.customWords && <p className="text-muted text-sm">You typed the words for this race, so sit this one out!</p>}
            <button
              className="text-bad self-start text-sm underline"
              disabled={busy}
              onClick={() => confirm("Close this race? Anyone who joined will see it was closed.") && act({ action: "close" })}
            >
              ✕ Close this race
            </button>
          </div>
        </div>
      )}

      {state.phase === "RACING" && (
        <div className="flex flex-col gap-4">
          <HurdleStatus state={state} now={now} busy={busy} act={act} />
          {state.readyFor === "NEXT" ? (
            <Standings state={state} subtitle={`After hurdle ${state.currentHurdle + 1} of 5`} />
          ) : (
            <RaceBoard racers={state.racers} now={now} scoring={state.scoring} />
          )}
          <button
            className="btn btn-danger self-start"
            disabled={busy}
            onClick={() => confirm("End the race now? Anyone still racing will be ranked by how far they got.") && act({ action: "end" })}
          >
            End race now
          </button>
        </div>
      )}

      {state.phase === "CANCELLED" && (
        <div className="panel flex flex-col items-start gap-3 p-6">
          <h2 className="font-display text-3xl font-bold">This race was closed</h2>
          <p className="text-muted">Nobody can join or play it. It stays in History until you delete it.</p>
          <Link href="/host" className="btn btn-primary">
            Create a new race
          </Link>
        </div>
      )}

      {state.phase === "FINISHED" && (
        <div className="flex flex-col gap-4">
          <FinalResults state={state} wide />
          <button
            className="btn btn-primary self-start text-xl"
            disabled={busy}
            onClick={async () => {
              const r = await act({ action: "rematch" });
              if (r?.code) router.push(`/host/${r.code}`);
            }}
          >
            {state.nextCode ? "Go to the rematch →" : "Start a rematch (new words) →"}
          </button>
          <p className="text-muted text-sm">Phones get a one-tap &ldquo;Join the rematch&rdquo; button. Open the TV display again for the new race.</p>
        </div>
      )}
    </main>
  );
}

function HurdleStatus({
  state,
  now,
  busy,
  act,
}: {
  state: GameStateDTO;
  now: number;
  busy: boolean;
  act: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const idx = state.currentHurdle;
  const opensAt = state.hurdleOpensAt ? new Date(state.hurdleOpensAt).getTime() : 0;
  const waiting = stillGoing(state.racers, idx);
  const total = state.racers.filter((r) => r.racing).length;
  const notReady = state.racers.filter((r) => r.racing && !r.finished && !r.checkedIn);

  if (state.readyFor) {
    return (
      <div className="panel flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex-1 text-lg">
          {state.readyFor === "NEXT" ? (
            <>
              <b>Everyone finished {hurdleName(idx).toLowerCase()}.</b> Waiting for Ready:
            </>
          ) : (
            <b>Continuing after the pause. Waiting for Ready:</b>
          )}{" "}
          <span className="text-muted">{notReady.length ? notReady.map((r) => r.name).join(", ") : "everyone's ready"}</span>
        </div>
        <button className="btn btn-primary text-base" disabled={busy} onClick={() => act({ action: "proceed" })}>
          ▶ Start now
        </button>
      </div>
    );
  }
  if (state.paused) {
    return (
      <div className="panel flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex-1 text-lg">
          ⏸ <b>Paused.</b> <span className="text-muted">The clock is stopped and boards are locked.</span>
        </div>
        <button className="btn btn-go text-base" disabled={busy} onClick={() => act({ action: "resume" })}>
          ▶ Continue (everyone taps Ready)
        </button>
      </div>
    );
  }
  if (now < opensAt) {
    return (
      <div className="panel px-4 py-3 text-lg">
        {hurdleName(idx)} starts in <b>{Math.max(1, Math.ceil((opensAt - now) / 1000))}</b>…
      </div>
    );
  }
  return (
    <div className="panel flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="flex-1 text-lg">
        <b>{hurdleName(idx)}</b> of 5 · {total - waiting.length} of {total} done
        {waiting.length > 0 && <span className="text-muted"> · waiting for {waiting.map((r) => r.name).join(", ")}</span>}
      </div>
      <button className="btn btn-ghost text-base" disabled={busy} onClick={() => act({ action: "pause" })}>
        ⏸ Pause
      </button>
      {waiting.length > 0 && (
        <button
          className="btn btn-danger text-base"
          disabled={busy}
          onClick={() =>
            confirm(
              `End ${hurdleName(idx).toLowerCase()} now? ${waiting.map((r) => r.name).join(", ")} will count it as missed (+${state.penaltySeconds}s) and everyone moves on.`,
            ) && act({ action: "endHurdle" })
          }
        >
          End this hurdle
        </button>
      )}
    </div>
  );
}
