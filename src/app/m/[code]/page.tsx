"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { MatchupView, useMatchup } from "@/components/Matchup";
import { Logo } from "@/components/ui";
import { api, ApiClientError } from "@/lib/client/api";

/** A matchup's permanent page: the score, streaks, last 7 days, records, and Start / Join. */
export default function MatchupPage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const { data, stats, error } = useMatchup(code.toUpperCase());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ code: string }>(`/api/m/${code.toUpperCase()}/race`, { method: "POST" });
      router.push(`/play/${r.code}`);
    } catch (err) {
      setMsg(err instanceof ApiClientError ? err.message : "Couldn't start the race.");
      setBusy(false);
    }
  };

  return (
    <main className="stage flex min-h-dvh flex-col items-center gap-4 px-4 py-5">
      <Link href="/">
        <Logo height={56} />
      </Link>
      {error && !data ? (
        <div className="panel max-w-md p-6 text-center">
          <p>{error}</p>
          <Link href="/" className="text-accent mt-3 inline-block underline">
            Go to the home page
          </Link>
        </div>
      ) : !data || !stats ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <>
          <MatchupView data={data} stats={stats} onStart={start} busy={busy} />
          {msg && <p className="text-bad">{msg}</p>}
        </>
      )}
    </main>
  );
}
