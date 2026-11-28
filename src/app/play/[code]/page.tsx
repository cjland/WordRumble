"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Board } from "@/components/Board";
import { HowToPlay } from "@/components/HowToPlay";
import { Countdown, HurdleTrack, Logo, Piece, ResultsTable, placeBadge, useConfetti } from "@/components/ui";
import { useGameState, useServerNow } from "@/hooks/useGameState";
import { api } from "@/lib/client/api";
import type { GameStateDTO, MeDTO, MyHurdleDTO } from "@/lib/dto";
import { HURDLE_COUNT, formatMs, ordinal } from "@/lib/rules";

/** How long a just-finished hurdle stays on screen (bounce / last row) before the break card. */
const LINGER_MS = 1300;

export default function PlayPage() {
  return (
    <Suspense>
      <Play />
    </Suspense>
  );
}

function Play() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  // ?watch=<id>: the host watching a demo player's phone (read-only).
  const watch = useSearchParams().get("watch");
  const url = watch
    ? `/api/games/${code}/state?view=bot&playerId=${encodeURIComponent(watch)}`
    : `/api/games/${code}/state?view=player`;
  const { state, error, offsetMs, refresh } = useGameState(url);
  const now = useServerNow(offsetMs, state?.phase === "RACING", 100);

  useEffect(() => {
    if (!watch && error && (error.status === 401 || error.status === 403)) router.replace(`/join/${code}`);
  }, [error, code, router, watch]);

  if (!state || !state.me) {
    return (
      <main className="stage flex items-center justify-center p-6">
        <p className="text-muted">{error && (error.status === 404 || watch) ? error.message : "Loading…"}</p>
      </main>
    );
  }
  const me = state.me;
  const readOnly = Boolean(watch);

  if (state.phase === "LOBBY") return <Lobby state={state} me={me} onChange={refresh} readOnly={readOnly} />;

  const startsAt = state.raceStartsAt ? new Date(state.raceStartsAt).getTime() : 0;
  if (state.phase === "RACING" && me.racing && now > 0 && now < startsAt) return <Countdown ms={startsAt - now} />;

  if (!me.racing) return <Spectator state={state} />;
  if (me.finishedAt || state.phase !== "RACING") return <Finished state={state} me={me} readOnly={readOnly} />;

  return <Racing state={state} me={me} now={now} onChange={refresh} readOnly={readOnly} />;
}

function Racing({
  state,
  me,
  now,
  onChange,
  readOnly,
}: {
  state: GameStateDTO;
  me: MeDTO;
  now: number;
  onChange: () => void;
  readOnly: boolean;
}) {
  const active = me.hurdles.find((h) => h.status === "ACTIVE");
  const prev = active && active.idx > 0 ? me.hurdles[active.idx - 1] : null;
  const prevEnd = prev?.endedAt ? new Date(prev.endedAt).getTime() : 0;
  const opensAt = active?.openedAt ? new Date(active.openedAt).getTime() : 0;

  let shown: MyHurdleDTO | null = active ?? null;
  let onBreak = false;
  if (prev && now < prevEnd + LINGER_MS) shown = prev;
  else if (active && now < opensAt) onBreak = true;

  const statuses = me.hurdles.map((h) => h.status);
  return (
    <main className="stage flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-3 pt-2">
        <span className="text-muted flex items-center gap-1 text-sm">
          <Piece id={me.piece} size={20} /> {me.name}
        </span>
        <HurdleTrack statuses={statuses} size={30} current={shown?.idx} />
        <MyTotal me={me} now={now} penaltySeconds={state.penaltySeconds} />
      </header>
      <MiniTrack state={state} meId={me.id} />
      {onBreak && prev ? (
        <BreakCard prev={prev} next={active!} ms={opensAt - now} penaltySeconds={state.penaltySeconds} />
      ) : shown ? (
        <Board key={shown.idx} code={state.code} hurdle={shown} now={now} onChange={onChange} readOnly={readOnly} />
      ) : (
        <p className="text-muted p-6 text-center">Loading your next hurdle…</p>
      )}
    </main>
  );
}

function MyTotal({ me, now, penaltySeconds }: { me: MeDTO; now: number; penaltySeconds: number }) {
  let total = 0;
  for (const h of me.hurdles) {
    if (h.ms !== null) total += h.ms + (h.status === "MISSED" ? penaltySeconds * 1000 : 0);
    else if (h.status === "ACTIVE" && h.openedAt) total += Math.max(0, now - new Date(h.openedAt).getTime());
  }
  return (
    <span className="font-mono text-sm tabular-nums" aria-label="Total time">
      Σ {formatMs(total)}
    </span>
  );
}

/** Where everyone is: each racer's piece sits on the hurdle they're working on. */
function MiniTrack({ state, meId }: { state: GameStateDTO; meId: string }) {
  const racers = state.racers.filter((r) => r.racing);
  if (racers.length < 2) return null;
  const me = racers.find((r) => r.id === meId);
  return (
    <div className="mx-auto mt-1 w-full max-w-sm px-3" aria-label={me?.place ? `You are in ${ordinal(me.place)} place` : undefined}>
      <div className="relative h-7">
        <div className="absolute top-1/2 right-2 left-2 h-[3px] -translate-y-1/2 rounded bg-white/15" />
        {Array.from({ length: HURDLE_COUNT + 1 }, (_, i) => (
          <div key={i} className="absolute top-1/2 h-2.5 w-[3px] -translate-y-1/2 bg-white/25" style={{ left: `calc(${(i / HURDLE_COUNT) * 100}% * 0.96 + 2%)` }} />
        ))}
        {racers.map((r, n) => {
          const stack = racers.filter((x, j) => j < n && x.hurdlesDone === r.hurdlesDone).length;
          return (
            <div
              key={r.id}
              className={`absolute top-0 transition-all duration-700 ${r.id === meId ? "z-10 scale-125" : "opacity-80"}`}
              style={{ left: `calc(${(r.hurdlesDone / HURDLE_COUNT) * 100}% * 0.96 + 2% - 10px + ${stack * 7}px)` }}
              title={r.name}
            >
              <Piece id={r.piece} size={18} />
            </div>
          );
        })}
      </div>
      {me?.place && (
        <p className="text-muted -mt-0.5 text-center text-xs">
          You&apos;re {ordinal(me.place)} of {racers.length}
        </p>
      )}
    </div>
  );
}

function BreakCard({ prev, next, ms, penaltySeconds }: { prev: MyHurdleDTO; next: MyHurdleDTO; ms: number; penaltySeconds: number }) {
  const cleared = prev.status === "SOLVED";
  return (
    <div className="flex flex-1 flex-col items-center justify-center p-6 text-center" aria-live="polite">
      <div className="font-display text-4xl font-bold">{cleared ? "Hurdle cleared! 🎉" : "Knocked it over!"}</div>
      {cleared ? (
        <p className="text-muted mt-3 text-lg">
          {prev.attempts} {prev.attempts === 1 ? "try" : "tries"} · {formatMs(prev.ms ?? 0)}
        </p>
      ) : (
        <p className="text-muted mt-3 text-lg">
          The word was <span className="font-mono font-bold tracking-widest text-white">{prev.answer}</span>
          <br />
          <span className="text-bad">+{penaltySeconds}s penalty</span>
        </p>
      )}
      <p className="mt-8 text-xl">
        {next.idx === HURDLE_COUNT - 1 ? "Final hurdle" : `Hurdle ${next.idx + 1}`} in{" "}
        <span className="text-accent font-display text-3xl font-bold">{Math.max(1, Math.ceil(ms / 1000))}</span>
      </p>
      <p className="text-muted mt-2 max-w-xs text-sm">
        {next.idx === HURDLE_COUNT - 1
          ? "Your four words are already filled in. You get 2 guesses!"
          : `${prev.answer} is already filled in as your first row.`}
      </p>
    </div>
  );
}

function Lobby({ state, me, onChange, readOnly }: { state: GameStateDTO; me: MeDTO; onChange: () => void; readOnly: boolean }) {
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    setBusy(true);
    try {
      await api(`/api/games/${state.code}/ready`, { method: "POST", body: { ready: !me.ready } });
      onChange();
    } finally {
      setBusy(false);
    }
  };
  const others = state.racers.filter((r) => r.id !== me.id);
  return (
    <main className="stage flex min-h-dvh flex-col items-center p-5">
      <Logo className="text-2xl" />
      <div className="mt-6 flex flex-col items-center">
        <Piece id={me.piece} size={64} />
        <div className="font-display mt-2 text-2xl font-bold">{me.name}</div>
        {!readOnly && (
          <Link href={`/join/${state.code}?edit=1`} className="text-muted text-sm underline">
            Change name or piece
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={busy || readOnly}
        className={`btn mt-8 w-full max-w-xs py-5 text-2xl ${me.ready ? "btn-ghost" : "btn-go"}`}
        aria-pressed={me.ready}
      >
        {me.ready ? "✓ Ready! (tap to undo)" : "I'm ready!"}
      </button>
      <p className="text-muted mt-3 text-center text-sm">
        {me.ready ? "Waiting for the host to start the race…" : "Tap when you're ready to race."}
      </p>
      <div className="mt-6 w-full max-w-sm">
        <HowToPlay penaltySeconds={state.penaltySeconds} />
      </div>
      {others.length > 0 && (
        <div className="mt-6 w-full max-w-sm">
          <h2 className="text-muted mb-2 text-sm">Also here</h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((r) => (
              <li key={r.id} className="panel flex items-center gap-1.5 px-3 py-1.5 text-sm">
                <Piece id={r.piece} size={18} /> {r.name} {r.ready ? "✓" : "…"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </main>
  );
}

function Spectator({ state }: { state: GameStateDTO }) {
  return (
    <main className="stage flex min-h-dvh flex-col items-center p-5 text-center">
      <Logo className="text-2xl" />
      <h1 className="font-display mt-8 text-3xl font-bold">{state.phase === "RACING" ? "Race in progress" : "Race over"}</h1>
      <p className="text-muted mt-2">This race started before you were ready. You&apos;re in the next one!</p>
      <Rematch state={state} />
      {state.phase !== "RACING" && (
        <div className="mt-6 w-full max-w-2xl">
          <ResultsTable racers={state.racers} words={state.words} />
        </div>
      )}
    </main>
  );
}

function Finished({ state, me, readOnly }: { state: GameStateDTO; me: MeDTO; readOnly: boolean }) {
  const mine = state.racers.find((r) => r.id === me.id);
  const over = state.phase !== "RACING";
  const stillRacing = state.racers.filter((r) => r.racing && !r.finished).length;
  useConfetti(Boolean(over && mine?.place === 1 && !readOnly));
  return (
    <main className="stage flex min-h-dvh flex-col items-center p-5 text-center">
      <HurdleTrack statuses={me.hurdles.map((h) => h.status)} size={34} />
      <h1 className="font-display mt-4 text-4xl font-bold">
        {over ? (mine?.place === 1 ? "You won! 🏆" : "Race over!") : me.finishedAt ? "Finished! 🏁" : "Race over!"}
      </h1>
      {mine && (
        <p className="mt-2 text-xl">
          {placeBadge(mine.place)} {!over && "so far · "}
          <span className="font-mono font-bold">{formatMs(mine.totalMs)}</span> · {mine.attempts} tries
        </p>
      )}
      {!over && <p className="text-muted mt-1">Waiting for {stillRacing} more {stillRacing === 1 ? "racer" : "racers"}…</p>}

      <div className="mt-5 grid w-full max-w-sm grid-cols-5 gap-2">
        {me.hurdles.map((h) => (
          <div key={h.idx} className={`panel px-1 py-2 text-center ${h.status === "MISSED" ? "border-bad/60" : ""}`}>
            <div className="text-muted text-[11px]">{h.idx === HURDLE_COUNT - 1 ? "Final" : `#${h.idx + 1}`}</div>
            <div className="font-mono text-xs font-bold tracking-wider">{h.answer ?? "?????"}</div>
            <div className="text-sm tabular-nums">{h.ms !== null ? formatMs(h.ms) : "–"}</div>
            <div className={`text-[11px] ${h.status === "MISSED" ? "text-bad" : "text-muted"}`}>
              {h.status === "MISSED" ? "missed" : h.status === "SOLVED" ? `${h.attempts} ${h.attempts === 1 ? "try" : "tries"}` : ""}
            </div>
          </div>
        ))}
      </div>

      {!readOnly && <Rematch state={state} />}

      <div className="mt-6 w-full max-w-2xl">
        <ResultsTable racers={state.racers} words={state.words} />
      </div>
    </main>
  );
}

function Rematch({ state }: { state: GameStateDTO }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!state.nextCode || !state.me) return null;
  const join = async () => {
    setBusy(true);
    try {
      await api(`/api/games/${state.nextCode}/join`, { method: "POST", body: { name: state.me!.name, piece: state.me!.piece } });
      router.push(`/play/${state.nextCode}`);
    } catch {
      router.push(`/join/${state.nextCode}`);
    }
  };
  return (
    <button type="button" className="btn btn-primary mt-6 px-8 text-xl" onClick={join} disabled={busy}>
      Join the rematch →
    </button>
  );
}
