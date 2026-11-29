"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MyMatchups } from "@/components/MyMatchups";
import { Logo } from "@/components/ui";

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  return (
    <main className="stage mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-8 px-5 py-12">
      <div className="flex flex-col items-center gap-4 text-center">
        <Logo variant="full" height={230} />
        <p className="text-muted text-lg">Race your family through five word puzzles.</p>
      </div>
      <form
        className="panel flex w-full flex-col gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (clean.length === 6) router.push(`/join/${clean}`);
        }}
      >
        <label htmlFor="code" className="font-display text-2xl font-semibold">
          Join a race
        </label>
        <input
          id="code"
          className="input font-display text-center text-3xl tracking-[0.35em] uppercase"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={8}
          placeholder="ABC123"
          value={clean}
          onChange={(e) => setCode(e.target.value)}
        />
        <p className="text-muted text-sm">Enter the code on the TV, or just scan the QR code.</p>
        <button className="btn btn-primary" type="submit" disabled={clean.length !== 6}>
          Join
        </button>
      </form>
      <MyMatchups />
      <div className="text-muted text-center">
        Running the race?{" "}
        <Link href="/host" className="text-accent font-semibold underline underline-offset-4">
          Host a game
        </Link>
      </div>
    </main>
  );
}
