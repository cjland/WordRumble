"use client";

import { useState } from "react";
import { prettyUrl } from "@/lib/client/api";

/**
 * Ways to send someone the race: the phone's share sheet (text, email, WhatsApp…), an email
 * with the code and link filled in, or copy the link.
 */
export function SharePanel({ code, url, title, compact }: { code: string; url: string; title: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = `Join my Word Rumble race "${title}"! Open ${url} or enter code ${code} at ${prettyUrl(url.replace(/\/join\/.*$/, ""))}`;
  const mailto = `mailto:?subject=${encodeURIComponent(`Word Rumble race ${code}`)}&body=${encodeURIComponent(
    `${text}\n\nTap the link on your phone to join. The code is ${code}.`,
  )}`;
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const btn = `btn btn-ghost ${compact ? "min-h-10 px-3 py-1 text-sm" : "text-base"}`;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2" aria-label="Share this race">
      {canShare && (
        <button
          type="button"
          className={btn}
          onClick={() => navigator.share({ title: "Word Rumble", text, url }).catch(() => {})}
        >
          📤 Share
        </button>
      )}
      <a className={btn} href={mailto}>
        ✉️ Email it
      </a>
      <button
        type="button"
        className={btn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            /* clipboard blocked: the link is shown on screen */
          }
        }}
      >
        {copied ? "✓ Copied" : "📋 Copy link"}
      </button>
    </div>
  );
}
