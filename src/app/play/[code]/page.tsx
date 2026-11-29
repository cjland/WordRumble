"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Board } from "@/components/Board";
import { FinalResults } from "@/components/FinalResults";
import { HowToPlay } from "@/components/HowToPlay";
import { MatchupCard } from "@/components/Matchup";
import { SharePanel } from "@/components/SharePanel";
import { Standings } from "@/components/Standings";
import { Countdown, Flag, HurdleTrack, Logo, MiniGrid, Piece, QR, hurdleName, stillGoing, useConfetti } from "@/components/ui";
import { useGameState, useServerNow } from "@/hooks/useGameState";
import { api, ApiClientError, joinUrlFor, prettyUrl } from "@/lib/client/api";
import type { GameStateDTO, MyHurdleDTO } from "@/lib/dto";
import { HURDLE_COUNT, SCORING_LABEL, formatMs, ordinal, roundPlaces } from "@/lib/rules";

/** How long a just-finished hurdle stays on screen (last row flips / bounces) before the next card. */
const LINGER_MS = 1300;

type Me = NonNullable<GameStateDTO["me"]>;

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
  const host = state.amHost && !readOnly;

  if (state.phase === "CANCELLED") return <Closed state={state} />;
  if (state.phase === "LOBBY") return <Lobby state={state} me={me} onChange={refresh} readOnly={readOnly} host={host} />;

  const opensAt = state.hurdleOpensAt ? new Date(state.hurdleOpensAt).getTime() : 0;
  if (state.phase === "RACING" && me.racing && state.currentHurdle === 0 && now > 0 && now < opensAt) return <Countdown ms={opensAt - now} />;

  const over = state.phase !== "RACING";
  return (
    <main className="stage flex min-h-dvh flex-col">
      {host && !over && <HostBar state={state} now={now} onChange={refresh} />}
      {!me.racing ? (
        <Spectator state={state} />
      ) : over ? (
        <Final state={state} me={me} readOnly={readOnly} host={host} />
      ) : me.finishedAt ? (
        <FinishedWaiting state={state} me={me} />
      ) : (
        <Racing state={state} me={me} now={now} onChange={refresh} readOnly={readOnly} />
      )}
    </main>
  );
}

/* ---------------- Racing ---------------- */

function Racing({ state, me, now, onChange, readOnly }: { state: GameStateDTO; me: Me; now: number; onChange: () => void; readOnly: boolean }) {
  const idx = state.currentHurdle;
  const cur = me.hurdles[idx];
  const opensAt = state.hurdleOpensAt ? new Date(state.hurdleOpensAt).getTime() : 0;
  const lastDone = [...me.hurdles].reverse().find((h) => h.endedAt);
  const lastEnd = lastDone?.endedAt ? new Date(lastDone.endedAt).getTime() : 0;

  let view: "board" | "wait" | "ready" | "next" | "paused" = "wait";
  let shown: MyHurdleDTO | undefined = cur;
  if (lastDone && now < lastEnd + LINGER_MS) {
    view = "board";
    shown = lastDone;
  } else if (state.readyFor === "NEXT") view = "ready";
  else if (state.paused) view = "paused";
  else if (cur?.status === "ACTIVE" && now < opensAt) view = "next";
  else if (cur?.status === "ACTIVE") view = "board";

  return (
    <>
      <header className="px-2 pt-2">
        <HurdleTrack statuses={me.hurdles.map((h) => h.status)} size={60} current={shown?.idx ?? idx} />
      </header>
      <StatusLine state={state} meId={me.id} idx={idx} />
      {view === "board" && shown ? (
        <Board key={shown.idx} code={state.code} hurdle={shown} now={now} onChange={onChange} readOnly={readOnly} blankKey={state.blankKey} penaltySeconds={state.penaltySeconds} />
      ) : view === "paused" ? (
        <PausedCard state={state} me={me} onChange={onChange} readOnly={readOnly} />
      ) : view === "ready" ? (
        <RoundDoneCard state={state} me={me} idx={idx} onChange={onChange} readOnly={readOnly} />
      ) : view === "next" ? (
        <NextCard state={state} idx={idx} ms={opensAt - now} prevWord={me.hurdles[idx - 1]?.answer ?? null} />
      ) : (
        <WaitCard state={state} me={me} idx={idx} />
      )}
    </>
  );
}

/** Rule: at the end of a hurdle you see your place on it, your tries and your time. */
function MyRoundResult({ state, me, idx }: { state: GameStateDTO; me: Me; idx: number }) {
  const h = me.hurdles[idx];
  if (!h || h.status === "ACTIVE" || h.status === "PENDING") return null;
  const rules = { scoring: state.scoring, secondsPerTry: state.secondsPerTry, penaltySeconds: state.penaltySeconds };
  const places = roundPlaces(state.racers.filter((r) => r.racing), idx, rules);
  const place = places.get(me.id);
  const roundDone = state.readyFor === "NEXT" || state.currentHurdle > idx;
  const cleared = h.status === "SOLVED";
  return (
    <div className="panel w-full max-w-md p-4 text-center">
      <div className="font-display text-3xl font-bold">{cleared ? "Hurdle cleared! 🎉" : "Knocked it over!"}</div>
      {!cleared && (
        <p className="text-muted mt-1">
          The word was <span className="font-mono font-bold tracking-widest text-white">{h.answer}</span>{" "}
          <span className="text-bad">(+{state.penaltySeconds}s)</span>
        </p>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Big label={roundDone ? "Place" : "Place so far"} value={place ? ordinal(place) : "–"} />
        <Big label="Tries" value={cleared ? String(h.attempts) : "✗"} />
        <Big label="Time" value={formatMs(h.ms ?? 0)} />
      </div>
    </div>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/5 py-2">
      <div className="font-display text-3xl font-bold tabular-nums">{value}</div>
      <div className="text-muted text-xs tracking-wide uppercase">{label}</div>
    </div>
  );
}

/** I'm done with this hurdle; others are still on it. */
function WaitCard({ state, me, idx }: { state: GameStateDTO; me: Me; idx: number }) {
  const left = stillGoing(state.racers, idx);
  return (
    <div className="flex flex-1 flex-col items-center gap-4 p-4" aria-live="polite">
      <MyRoundResult state={state} me={me} idx={idx} />
      <p className="text-center text-lg">
        {left.length > 0 ? `Waiting for ${left.length === 1 ? left[0].name : `${left.length} more racers`}…` : "Everyone's done!"}
      </p>
      <ul className="w-full max-w-md space-y-1.5">
        {left.map((r) => (
          <li key={r.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-1.5">
            <Piece id={r.piece} size={20} />
            <span className="flex-1 truncate">{r.name}</span>
            <span className="text-muted text-sm">{r.hurdles[idx].attempts} tries so far</span>
            <MiniGrid h={r.hurdles[idx]} size={5} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Everyone has finished the hurdle: results, standings, and a Ready button for the next one. */
function RoundDoneCard({ state, me, idx, onChange, readOnly }: { state: GameStateDTO; me: Me; idx: number; onChange: () => void; readOnly: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-4 p-4" aria-live="polite">
      <MyRoundResult state={state} me={me} idx={idx} />
      <ReadyButton state={state} me={me} onChange={onChange} readOnly={readOnly} label={`Ready for ${hurdleName(idx + 1).toLowerCase()}!`} />
      <Standings state={state} meId={me.id} subtitle={`After hurdle ${idx + 1} of ${HURDLE_COUNT} · ${SCORING_LABEL[state.scoring]}`} />
    </div>
  );
}

function PausedCard({ state, me, onChange, readOnly }: { state: GameStateDTO; me: Me; onChange: () => void; readOnly: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center" aria-live="polite">
      <div className="text-6xl" aria-hidden>
        ⏸
      </div>
      <h2 className="font-display text-4xl font-bold">Paused</h2>
      <p className="text-muted">The clock is stopped. Your board is safe.</p>
      {state.readyFor === "RESUME" ? (
        <ReadyButton state={state} me={me} onChange={onChange} readOnly={readOnly} label="Ready to continue!" />
      ) : (
        <p className="text-muted">Waiting for the host to continue…</p>
      )}
    </div>
  );
}

/** Tap Ready; shows who we're still waiting for. */
function ReadyButton({ state, me, onChange, readOnly, label }: { state: GameStateDTO; me: Me; onChange: () => void; readOnly: boolean; label: string }) {
  const [busy, setBusy] = useState(false);
  const waiting = state.racers.filter((r) => r.racing && !r.finished && !r.checkedIn);
  const tap = async () => {
    setBusy(true);
    try {
      await api(`/api/games/${state.code}/checkin`, { method: "POST" });
      onChange();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-2">
      {me.checkedIn ? (
        <div className="btn btn-ghost w-full py-4 text-xl" role="status">
          ✓ You&apos;re ready
        </div>
      ) : (
        <button type="button" className="btn btn-go w-full py-4 text-2xl" onClick={tap} disabled={busy || readOnly}>
          {label}
        </button>
      )}
      <p className="text-muted text-center text-sm">
        {waiting.length === 0 ? "Everyone's ready…" : `Waiting for ${waiting.map((r) => r.name).join(", ")}`}
      </p>
    </div>
  );
}

/** Everyone is ready: short countdown to the next hurdle. */
function NextCard({ state, idx, ms, prevWord }: { state: GameStateDTO; idx: number; ms: number; prevWord: string | null }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center" aria-live="polite">
      <p className="text-muted text-xl">{state.paused ? "Continuing in" : `${hurdleName(idx)} starts in`}</p>
      <div className="font-display text-accent text-8xl font-bold">{Math.max(1, Math.ceil(ms / 1000))}</div>
      {idx > 0 && (
        <p className="text-muted max-w-xs text-sm">
          {idx === HURDLE_COUNT - 1
            ? "Your four words are already filled in. You get 2 guesses!"
            : `${prevWord ?? "The last word"} is already filled in as your first row.`}
        </p>
      )}
    </div>
  );
}

/** One plain line: overall place, and how many have finished this hurdle. */
function StatusLine({ state, meId, idx }: { state: GameStateDTO; meId: string; idx: number }) {
  const racers = state.racers.filter((r) => r.racing);
  if (racers.length < 2) return null;
  const me = racers.find((r) => r.id === meId);
  const done = racers.filter((r) => r.hurdles[idx]?.status === "SOLVED" || r.hurdles[idx]?.status === "MISSED").length;
  return (
    <p className="text-muted mt-1 text-center text-sm">
      {me?.place && me.hurdlesDone > 0 && (
        <>
          You&apos;re <b className="text-white">{ordinal(me.place)}</b> of {racers.length} ·{" "}
        </>
      )}
      {done} of {racers.length} done with this hurdle
    </p>
  );
}

/* ---------------- Host controls on a phone ---------------- */

function useHostAction(code: string, onChange: () => void) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const act = async (body: Record<string, unknown>): Promise<{ code?: string } | undefined> => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ code?: string }>(`/api/games/${code}/action`, { method: "POST", body });
      onChange();
      return r;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "UNREADY_PLAYERS") {
        const n = Number(err.details?.notReady ?? 0);
        if (confirm(`${n} ${n === 1 ? "player isn't" : "players aren't"} ready. Start without them?`)) return act({ ...body, allowUnready: true });
      } else setMsg(err instanceof ApiClientError ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, msg, act };
}

/** Pause / continue / start now / end hurdle, for a host playing on their own phone. */
function HostBar({ state, now, onChange }: { state: GameStateDTO; now: number; onChange: () => void }) {
  const { busy, msg, act } = useHostAction(state.code, onChange);
  const opensAt = state.hurdleOpensAt ? new Date(state.hurdleOpensAt).getTime() : 0;
  const open = now >= opensAt;
  const going = stillGoing(state.racers, state.currentHurdle);
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 border-b border-white/10 bg-black/20 px-2 py-1.5 text-sm" aria-label="Host controls">
      <span className="text-muted mr-1">Host:</span>
      {state.readyFor ? (
        <button className="btn btn-ghost min-h-9 px-3 py-1 text-sm" disabled={busy} onClick={() => act({ action: "proceed" })}>
          ▶ Start now
        </button>
      ) : state.paused ? (
        <button className="btn btn-go min-h-9 px-3 py-1 text-sm" disabled={busy} onClick={() => act({ action: "resume" })}>
          ▶ Continue
        </button>
      ) : (
        open && (
          <button className="btn btn-ghost min-h-9 px-3 py-1 text-sm" disabled={busy} onClick={() => act({ action: "pause" })}>
            ⏸ Pause
          </button>
        )
      )}
      {!state.paused && !state.readyFor && open && going.length > 0 && (
        <button
          className="btn btn-ghost min-h-9 px-3 py-1 text-sm"
          disabled={busy}
          onClick={() =>
            confirm(`End this hurdle? ${going.map((r) => r.name).join(", ")} will count it as missed (+${state.penaltySeconds}s).`) &&
            act({ action: "endHurdle" })
          }
        >
          ⏭ End hurdle
        </button>
      )}
      <WatchBotsLink state={state} className="btn btn-ghost min-h-9 px-3 py-1 text-sm" short />
      <a href={`/host/${state.code}`} className="btn btn-ghost min-h-9 px-3 py-1 text-sm">
        🖥 Host screen
      </a>
      <button
        className="btn btn-danger min-h-9 px-3 py-1 text-sm"
        disabled={busy}
        onClick={() => confirm("End the race now?") && act({ action: "end" })}
      >
        ■ End race
      </button>
      {msg && <span className="text-bad w-full text-center">{msg}</span>}
    </div>
  );
}

/** Opens the "watch the demo players" screen in a new tab (only when there are demo players). */
function WatchBotsLink({ state, className, short }: { state: GameStateDTO; className: string; short?: boolean }) {
  if (!state.racers.some((r) => r.isBot)) return null;
  return (
    <a href={`/host/${state.code}/bots`} target="_blank" rel="noopener" className={className}>
      👀 {short ? "Watch bots" : "Watch demo players"}
    </a>
  );
}

/* ---------------- Lobby ---------------- */

function Lobby({ state, me, onChange, readOnly, host }: { state: GameStateDTO; me: Me; onChange: () => void; readOnly: boolean; host: boolean }) {
  const [busy, setBusy] = useState(false);
  const { busy: hostBusy, msg, act } = useHostAction(state.code, onChange);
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
  const ready = state.racers.filter((r) => r.ready).length;
  const joinUrl = joinUrlFor(state.code);
  return (
    <main className="stage flex min-h-dvh flex-col items-center p-5">
      <Logo variant="full" height={120} />
      {host && (
        <div className="panel mt-3 flex w-full max-w-sm flex-col items-center gap-2 p-4">
          <p className="font-display text-xl">Scan to join</p>
          <QR url={joinUrl} size={180} />
          <div className="font-mono text-3xl font-bold tracking-widest">{state.code}</div>
          <div className="text-muted text-xs break-all">{prettyUrl(joinUrl)}</div>
          <SharePanel code={state.code} url={joinUrl} title={state.title} compact />
          <div className="mt-1 flex items-center gap-4 text-sm">
            <Link href={`/host/${state.code}`} className="text-muted underline">
              Open the host screen
            </Link>
            <button
              type="button"
              className="text-bad underline"
              disabled={hostBusy}
              onClick={() => confirm("Close this race? Anyone who joined will see it was closed.") && act({ action: "close" })}
            >
              Close this race
            </button>
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-col items-center">
        <Piece id={me.piece} size={56} />
        <div className="font-display mt-1 text-2xl font-bold">{me.name}</div>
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
        className={`btn mt-5 w-full max-w-xs py-5 text-2xl ${me.ready ? "btn-ghost" : "btn-go"}`}
        aria-pressed={me.ready}
      >
        {me.ready ? "✓ Ready! (tap to undo)" : "I'm ready!"}
      </button>
      {host ? (
        <div className="mt-3 flex w-full max-w-xs flex-col gap-2">
          <button className="btn btn-primary py-4 text-xl" disabled={hostBusy || ready === 0} onClick={() => act({ action: "start" })}>
            <Flag size={24} /> Start the race ({ready} ready)
          </button>
          {state.host?.demoTools && (
            <button className="btn btn-ghost text-sm" disabled={hostBusy} onClick={() => act({ action: "demo" })}>
              + Add 3 demo players
            </button>
          )}
          <WatchBotsLink state={state} className="btn btn-ghost text-sm" />
          {msg && <p className="text-bad text-center text-sm">{msg}</p>}
        </div>
      ) : (
        <p className="text-muted mt-3 text-center text-sm">{me.ready ? "Waiting for the host to start the race…" : "Tap when you're ready to race."}</p>
      )}
      <p className="text-muted mt-3 text-sm">Winner: {SCORING_LABEL[state.scoring]}</p>
      {state.matchupCode && !readOnly && (
        <div className="mt-4 flex w-full justify-center">
          <MatchupCard code={state.matchupCode} />
        </div>
      )}
      {others.length > 0 && (
        <div className="mt-4 w-full max-w-sm">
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
      <div className="mt-6 w-full max-w-sm">
        <HowToPlay penaltySeconds={state.penaltySeconds} blankKey={state.blankKey} sameWords={state.sameWords} />
      </div>
    </main>
  );
}

/* ---------------- After the race ---------------- */

function Closed({ state }: { state: GameStateDTO }) {
  return (
    <main className="stage flex min-h-dvh flex-col items-center gap-4 p-6 text-center">
      <Logo height={64} />
      <div className="panel mt-6 max-w-sm p-6">
        <div className="text-5xl" aria-hidden>
          🚪
        </div>
        <h1 className="font-display mt-2 text-3xl font-bold">This race was closed</h1>
        <p className="text-muted mt-2">{state.title} won&apos;t be played. Ask for the new code, or start one yourself.</p>
        <div className="mt-4 flex flex-col gap-2">
          {state.amHost && (
            <Link href="/host" className="btn btn-primary">
              Create a new race
            </Link>
          )}
          <Link href="/" className="btn btn-ghost">
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}

function Spectator({ state }: { state: GameStateDTO }) {
  return (
    <div className="flex flex-col items-center p-5 text-center">
      <Logo height={56} />
      <h1 className="font-display mt-6 text-3xl font-bold">{state.phase === "RACING" ? "Race in progress" : "Race over"}</h1>
      <p className="text-muted mt-2">This race started before you were ready. You&apos;re in the next one!</p>
      <Rematch state={state} host={false} />
      <div className="mt-6 w-full">
        {state.phase === "RACING" ? (
          <Standings state={state} subtitle={`${hurdleName(state.currentHurdle)} of ${HURDLE_COUNT}`} />
        ) : (
          <FinalResults state={state} />
        )}
      </div>
    </div>
  );
}

function FinishedWaiting({ state, me }: { state: GameStateDTO; me: Me }) {
  const left = state.racers.filter((r) => r.racing && !r.finished);
  return (
    <div className="flex flex-col items-center gap-4 p-4 text-center">
      <HurdleTrack statuses={me.hurdles.map((h) => h.status)} size={60} />
      <h1 className="font-display text-4xl font-bold">
        Finished! <Flag size={34} />
      </h1>
      <MyRoundResult state={state} me={me} idx={HURDLE_COUNT - 1} />
      <p className="text-muted">Waiting for {left.length === 1 ? left[0].name : `${left.length} more racers`}…</p>
      <Standings state={state} meId={me.id} subtitle="Final hurdle in progress" />
    </div>
  );
}

function Final({ state, me, readOnly, host }: { state: GameStateDTO; me: Me; readOnly: boolean; host: boolean }) {
  const mine = state.racers.find((r) => r.id === me.id);
  useConfetti(Boolean(mine?.place === 1 && !readOnly));
  return (
    <div className="flex flex-col items-center gap-4 p-4">
      <Logo height={52} />
      {!readOnly && <Rematch state={state} host={host} />}
      {state.matchupCode && !readOnly && <MatchupCard code={state.matchupCode} justFinished />}
      <FinalResults state={state} meId={me.id} />
      {!readOnly && (
        <Link href="/" className="text-muted text-sm underline">
          Done for now — back to home
        </Link>
      )}
    </div>
  );
}

/** Anyone who raced can start the rematch (same settings, new words); the others get a one-tap join. */
function Rematch({ state }: { state: GameStateDTO; host?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!state.me) return null;
  const go = async () => {
    setBusy(true);
    try {
      if (state.nextCode) {
        await api(`/api/games/${state.nextCode}/join`, { method: "POST", body: { name: state.me!.name, piece: state.me!.piece } });
        router.push(`/play/${state.nextCode}`);
      } else {
        const r = await api<{ code: string }>(`/api/games/${state.code}/rematch`, { method: "POST" });
        router.push(`/play/${r.code}`);
      }
    } catch {
      setBusy(false);
      if (state.nextCode) router.push(`/join/${state.nextCode}`);
    }
  };
  return (
    <button type="button" className="btn btn-primary mt-2 w-full max-w-sm py-4 text-xl" onClick={go} disabled={busy}>
      {state.nextCode ? "Join the rematch →" : "🔁 Rematch!"}
    </button>
  );
}
