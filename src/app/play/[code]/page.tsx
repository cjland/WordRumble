"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Board } from "@/components/Board";
import { HowToPlay } from "@/components/HowToPlay";
import { Countdown, HurdleTrack, Logo, MiniGrid, Piece, ResultsTable, placeBadge, useConfetti } from "@/components/ui";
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
  const idx = state.currentHurdle;
  const cur = me.hurdles[idx];
  const opensAt = state.hurdleOpensAt ? new Date(state.hurdleOpensAt).getTime() : 0;
  // The hurdle I finished most recently: keep its board up briefly so the last row can flip/bounce.
  const lastDone = [...me.hurdles].reverse().find((h) => h.endedAt);
  const lastEnd = lastDone?.endedAt ? new Date(lastDone.endedAt).getTime() : 0;

  let view: "board" | "wait" | "next" = "wait";
  let shown: MyHurdleDTO | undefined = cur;
  if (lastDone && now < lastEnd + LINGER_MS) {
    view = "board";
    shown = lastDone;
  } else if (cur?.status === "ACTIVE" && now < opensAt) view = "next";
  else if (cur?.status === "ACTIVE") view = "board";

  const statuses = me.hurdles.map((h) => h.status);
  return (
    <main className="stage flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-3 pt-2">
        <span className="text-muted flex items-center gap-1 text-sm">
          <Piece id={me.piece} size={20} /> {me.name}
        </span>
        <HurdleTrack statuses={statuses} size={30} current={shown?.idx ?? idx} />
        <MyTotal me={me} now={now} penaltySeconds={state.penaltySeconds} />
      </header>
      <MiniTrack state={state} meId={me.id} />
      {view === "board" && shown ? (
        <Board key={shown.idx} code={state.code} hurdle={shown} now={now} onChange={onChange} readOnly={readOnly} />
      ) : view === "next" ? (
        <NextCard state={state} me={me} idx={idx} ms={opensAt - now} />
      ) : (
        <WaitCard state={state} me={me} idx={idx} />
      )}
    </main>
  );
}

/** "Hurdle cleared! 3 tries · 14.2s" or "Knocked it over! The word was …" */
function MyResult({ h, penaltySeconds }: { h: MyHurdleDTO; penaltySeconds: number }) {
  const cleared = h.status === "SOLVED";
  return (
    <div className="text-center">
      <div className="font-display text-4xl font-bold">{cleared ? "Hurdle cleared! 🎉" : "Knocked it over!"}</div>
      {cleared ? (
        <p className="text-muted mt-2 text-lg">
          {h.attempts} {h.attempts === 1 ? "try" : "tries"} · {formatMs(h.ms ?? 0)}
        </p>
      ) : (
        <p className="text-muted mt-2 text-lg">
          The word was <span className="font-mono font-bold tracking-widest text-white">{h.answer}</span>
          <br />
          <span className="text-bad">+{penaltySeconds}s penalty</span>
        </p>
      )}
    </div>
  );
}

/** Everyone's result on one hurdle: fastest first, misses last, people still going at the end. */
function HurdleResults({ state, idx, meId }: { state: GameStateDTO; idx: number; meId: string }) {
  const rows = state.racers
    .filter((r) => r.racing)
    .map((r) => ({ r, h: r.hurdles[idx] }))
    .sort((a, b) => {
      const rank = (x: typeof a) => (x.h.status === "SOLVED" ? 0 : x.h.status === "MISSED" ? 1 : 2);
      return rank(a) - rank(b) || (a.h.ms ?? 0) - (b.h.ms ?? 0) || a.h.attempts - b.h.attempts;
    });
  return (
    <ul className="w-full max-w-sm space-y-1.5" aria-label={`Results for hurdle ${idx + 1}`}>
      {rows.map(({ r, h }) => (
        <li key={r.id} className={`flex items-center gap-2 rounded-lg px-3 py-1.5 ${r.id === meId ? "bg-accent/15" : "bg-white/5"}`}>
          <Piece id={r.piece} size={20} />
          <span className="flex-1 truncate">{r.name}</span>
          {h.status === "ACTIVE" ? (
            <span className="text-muted flex items-center gap-2 text-sm">
              still going <MiniGrid h={h} size={5} />
            </span>
          ) : h.status === "MISSED" ? (
            <span className="text-bad text-sm tabular-nums">missed · {formatMs(h.ms ?? 0)}</span>
          ) : (
            <span className="text-sm tabular-nums">
              {h.attempts} {h.attempts === 1 ? "try" : "tries"} · <b>{formatMs(h.ms ?? 0)}</b>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** I'm done with this hurdle; others are still on it. */
function WaitCard({ state, me, idx }: { state: GameStateDTO; me: MeDTO; idx: number }) {
  const h = me.hurdles[idx];
  const left = state.racers.filter((r) => r.racing && r.hurdles[idx]?.status === "ACTIVE");
  return (
    <div className="flex flex-1 flex-col items-center gap-5 p-5" aria-live="polite">
      {h && h.status !== "ACTIVE" && <MyResult h={h} penaltySeconds={state.penaltySeconds} />}
      <p className="text-center text-lg">
        {left.length > 0 ? (
          <>
            Waiting for {left.length === 1 ? left[0].name : `${left.length} more racers`}…
            <span className="text-muted block text-sm">The next hurdle starts when everyone is done.</span>
          </>
        ) : (
          "Everyone's done! Next hurdle coming up…"
        )}
      </p>
      <HurdleResults state={state} idx={idx} meId={me.id} />
    </div>
  );
}

/** Everyone finished the last hurdle: countdown to the next one, with how that hurdle went. */
function NextCard({ state, me, idx, ms }: { state: GameStateDTO; me: MeDTO; idx: number; ms: number }) {
  const prev = me.hurdles[idx - 1];
  return (
    <div className="flex flex-1 flex-col items-center gap-5 p-5" aria-live="polite">
      {prev && <MyResult h={prev} penaltySeconds={state.penaltySeconds} />}
      <p className="text-center text-xl">
        {idx === HURDLE_COUNT - 1 ? "Final hurdle" : `Hurdle ${idx + 1}`} starts in{" "}
        <span className="text-accent font-display text-4xl font-bold">{Math.max(1, Math.ceil(ms / 1000))}</span>
        <span className="text-muted mt-1 block text-sm">
          {idx === HURDLE_COUNT - 1
            ? "Your four words are already filled in. You get 2 guesses!"
            : `${prev?.answer ?? "The last word"} is already filled in as your first row.`}
        </span>
      </p>
      {idx > 0 && <HurdleResults state={state} idx={idx - 1} meId={me.id} />}
    </div>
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
