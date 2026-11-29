"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Logo } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";
import { PIECES } from "@/lib/pieces";

type Info = {
  code: string;
  title: string;
  phase: string;
  me: { name: string; piece: string } | null;
  profile: { name: string; piece: string } | null;
};

export default function JoinPage() {
  return (
    <Suspense>
      <Join />
    </Suspense>
  );
}

function Join() {
  const { code: raw } = useParams<{ code: string }>();
  const code = raw.toUpperCase();
  const router = useRouter();
  const edit = useSearchParams().get("edit") === "1";
  const [info, setInfo] = useState<Info | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [piece, setPiece] = useState<string>(PIECES[0].id);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Info>(`/api/games/${code}/info`)
      .then((i) => {
        setInfo(i);
        if (!i.me && i.profile) {
          // Remembered from last time on this phone.
          setName(i.profile.name);
          setPiece(i.profile.piece);
        }
        if (i.me) {
          // Already in this game on this phone: straight back in (unless they want to edit).
          if (!edit) router.replace(`/play/${code}`);
          setName(i.me.name);
          setPiece(i.me.piece);
        }
      })
      .catch((e) => setError(e instanceof ApiClientError ? e.message : "Couldn't load the game."));
  }, [code, edit, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/games/${code}/join`, { method: "POST", body: { name, piece } });
      router.push(`/play/${code}`);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Couldn't join. Try again.");
      setBusy(false);
    }
  };

  const closed = info && info.phase !== "LOBBY" && !info.me;
  return (
    <main className="stage mx-auto flex min-h-dvh max-w-md flex-col items-center px-5 py-8">
      <Logo variant="full" height={150} />
      {info && <p className="text-muted mt-1">{info.title}</p>}
      {closed ? (
        <div className="panel mt-10 p-6 text-center">
          <p className="font-display text-2xl">{info?.phase === "CANCELLED" ? "This race was closed." : "This race has already started."}</p>
          <p className="text-muted mt-2">{info?.phase === "CANCELLED" ? "Ask for the new code." : "Ask the host to start a rematch and scan again."}</p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-8 flex w-full flex-col gap-5">
          <label className="flex flex-col gap-2">
            <span className="font-display text-xl">Your name</span>
            <input
              className="input"
              value={name}
              maxLength={20}
              autoComplete="nickname"
              autoFocus
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Grandma Jo"
              required
            />
          </label>
          <fieldset>
            <legend className="font-display mb-2 text-xl">Pick your racer</legend>
            <div className="grid grid-cols-6 gap-2">
              {PIECES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-label={p.label}
                  aria-pressed={piece === p.id}
                  onClick={() => setPiece(p.id)}
                  className={`flex aspect-square items-center justify-center rounded-xl text-3xl transition ${
                    piece === p.id ? "bg-accent/30 ring-accent ring-2" : "bg-white/5"
                  }`}
                >
                  {p.emoji}
                </button>
              ))}
            </div>
          </fieldset>
          {error && (
            <p className="text-bad" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-go py-4 text-xl" type="submit" disabled={busy || !name.trim() || !info}>
            {info?.me ? "Save" : "Join the race"}
          </button>
        </form>
      )}
    </main>
  );
}
