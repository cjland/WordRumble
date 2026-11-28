"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { HowToPlay } from "@/components/HowToPlay";
import { Countdown, Logo, Piece, QR, RaceBoard, ResultsTable, hurdleName, stillGoing, useConfetti } from "@/components/ui";
import { useGameState, useServerNow } from "@/hooks/useGameState";
import { joinUrlFor, prettyUrl } from "@/lib/client/api";
import type { GameStateDTO } from "@/lib/dto";
import { formatMs } from "@/lib/rules";

export default function DisplayPage() {
  return (
    <Suspense>
      <Display />
    </Suspense>
  );
}

function Display() {
  const { code } = useParams<{ code: string }>();
  const key = useSearchParams().get("key") ?? "";
  const router = useRouter();
  const { state, error, offsetMs } = useGameState(`/api/games/${code}/state?view=display&key=${encodeURIComponent(key)}`);
  const now = useServerNow(offsetMs, state?.phase === "RACING", 100);

  // Follow the host into a rematch.
  useEffect(() => {
    if (state?.nextCode && state.nextDisplayKey) {
      router.replace(`/display/${state.nextCode}?key=${encodeURIComponent(state.nextDisplayKey)}`);
    }
  }, [state?.nextCode, state?.nextDisplayKey, router]);

  if (!state) {
    return <main className="stage text-muted flex items-center justify-center p-10 text-2xl">{error?.message ?? "Loading…"}</main>;
  }
  const opensAt = state.hurdleOpensAt ? new Date(state.hurdleOpensAt).getTime() : 0;
  const idx = state.currentHurdle;
  const waitingOn = stillGoing(state.racers, idx);
  const doneCount = state.racers.filter((r) => r.racing).length - waitingOn.length;

  return (
    <main className="stage relative flex min-h-dvh flex-col px-[3vw] py-[2.5vh]">
      <FullscreenButton />
      {state.phase === "LOBBY" && <Lobby state={state} />}
      {state.phase === "RACING" && now > 0 && now < opensAt && (
        <Countdown ms={opensAt - now} label={idx === 0 ? "Get ready…" : `${hurdleName(idx)} of 5`} />
      )}
      {state.phase === "RACING" && (
        <>
          <header className="mb-4 flex items-center justify-between">
            <Logo className="text-4xl" />
            <div className="font-display text-muted text-3xl">{state.title}</div>
            <div className="font-display text-5xl font-bold" aria-live="polite">
              {hurdleName(idx)} <span className="text-muted text-3xl">of 5</span>
            </div>
          </header>
          {now >= opensAt && doneCount > 0 && waitingOn.length > 0 && (
            <div className="panel border-accent/50 mb-4 px-5 py-3 text-center text-3xl">
              ✅ {doneCount} done · ⏳ waiting for{" "}
              <b>{waitingOn.length <= 3 ? waitingOn.map((r) => r.name).join(", ") : `${waitingOn.length} racers`}</b>
            </div>
          )}
          <RaceBoard racers={state.racers} now={now} big />
          <p className="text-muted mt-auto pt-4 text-center text-xl">
            Everyone starts each hurdle together · Missed hurdle = +{state.penaltySeconds}s · Fastest total solving time wins
          </p>
        </>
      )}
      {state.phase === "FINISHED" && <Results state={state} />}
    </main>
  );
}

function Lobby({ state }: { state: GameStateDTO }) {
  const url = joinUrlFor(state.code);
  const ready = state.racers.filter((r) => r.ready).length;
  return (
    <div className="grid flex-1 grid-cols-[auto_1fr] gap-[3vw]">
      <div className="flex flex-col items-center justify-center gap-5">
        <Logo className="text-6xl" />
        <div className="font-display text-muted text-3xl">{state.title}</div>
        <div className="font-display text-5xl font-bold">Scan to join</div>
        <QR url={url} size={320} />
        <div className="font-mono text-6xl font-bold tracking-[0.2em]">{state.code}</div>
        <div className="text-muted text-2xl">{prettyUrl(url)}</div>
      </div>
      <div className="flex flex-col gap-5">
        <h2 className="font-display text-4xl">
          Racers <span className="text-muted">({ready} ready)</span>
        </h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
          {state.racers.map((r) => (
            <div key={r.id} className={`panel flex items-center gap-3 px-4 py-3 ${r.ready ? "border-good/70" : ""}`}>
              <Piece id={r.piece} size={44} />
              <span className="font-display flex-1 truncate text-3xl">{r.name}</span>
              <span className={`text-2xl ${r.ready ? "text-good" : "text-muted"}`}>{r.ready ? "✓ Ready" : "…"}</span>
            </div>
          ))}
          {state.racers.length === 0 && <p className="text-muted text-2xl">Nobody yet. Grab your phone!</p>}
        </div>
        <div className="mt-auto">
          <HowToPlay penaltySeconds={state.penaltySeconds} big />
        </div>
      </div>
    </div>
  );
}

function Results({ state }: { state: GameStateDTO }) {
  useConfetti(true);
  const top = state.racers.filter((r) => r.racing && r.place !== null && r.place <= 3);
  const podium = [top.find((r) => r.place === 2), top.find((r) => r.place === 1), top.find((r) => r.place === 3)];
  const heights = ["h-32", "h-44", "h-24"];
  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex items-center justify-between">
        <Logo className="text-4xl" />
        <div className="font-display text-5xl font-bold">🏁 Final results</div>
        <div className="font-display text-muted text-3xl">{state.title}</div>
      </header>
      <div className="flex items-end justify-center gap-6">
        {podium.map((r, i) =>
          r ? (
            <div key={r.id} className="flex w-64 flex-col items-center">
              <Piece id={r.piece} size={i === 1 ? 90 : 64} />
              <div className="font-display mt-2 truncate text-3xl font-bold">{r.name}</div>
              <div className="text-muted font-mono text-2xl">{formatMs(r.totalMs)}</div>
              <div
                className={`mt-2 flex w-full items-start justify-center rounded-t-xl pt-2 text-5xl ${heights[i]} ${
                  r.place === 1 ? "bg-accent/80" : r.place === 2 ? "bg-white/40" : "bg-[#c07a3a]/70"
                }`}
              >
                {r.place === 1 ? "🥇" : r.place === 2 ? "🥈" : "🥉"}
              </div>
            </div>
          ) : (
            <div key={i} className="w-64" />
          ),
        )}
      </div>
      <div className="panel p-4">
        <ResultsTable racers={state.racers} words={state.words} big />
      </div>
    </div>
  );
}

function FullscreenButton() {
  return (
    <button
      type="button"
      className="text-muted absolute top-3 right-3 z-40 rounded-lg bg-white/5 px-3 py-1 text-sm hover:bg-white/10"
      onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
    >
      ⛶ Fullscreen
    </button>
  );
}
