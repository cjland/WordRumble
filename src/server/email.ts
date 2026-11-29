import "server-only";
import type { Game } from "@/db/schema";
import { emailEnabled, env } from "@/lib/env";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Emails the host a new race's code and links (when RESEND_API_KEY and HOST_EMAIL are set), so
 * they can forward it to the other players. Failures are logged and never block the race.
 */
export async function emailRaceToHost(game: Game, base: string): Promise<boolean> {
  if (!emailEnabled()) return false;
  const e = env();
  const join = `${base}/join/${game.code}`;
  const hostScreen = `${base}/host/${game.code}`;
  const scoring = { time: "Fastest time", tries: "Fewest tries", triesTime: "Tries + time" }[game.settings.scoring ?? "time"];
  const html = `
  <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;background:#101733;color:#fff;border-radius:16px">
    <h1 style="margin:0 0 4px;font-size:24px">Word Rumble: ${esc(game.title)}</h1>
    <p style="margin:0 0 16px;color:#b9c0dd">Your race is ready. Forward this email or share the link.</p>
    <p style="margin:0;color:#b9c0dd">Race code</p>
    <p style="margin:0 0 16px;font-size:40px;font-weight:800;letter-spacing:6px">${game.code}</p>
    <p style="margin:0 0 16px"><a href="${join}" style="display:inline-block;background:#2ea865;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:700">Join the race</a></p>
    <p style="margin:0 0 4px;color:#b9c0dd">Join link: <a href="${join}" style="color:#f4c14f">${join}</a></p>
    <p style="margin:0 0 16px;color:#b9c0dd">Host screen: <a href="${hostScreen}" style="color:#f4c14f">${hostScreen}</a></p>
    <p style="margin:0;color:#b9c0dd;font-size:13px">Winner: ${scoring} · ${game.settings.sameWords === false ? "different words for each player" : "same words for everyone"}</p>
  </div>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: e.EMAIL_FROM || "Word Rumble <onboarding@resend.dev>",
        to: [e.HOST_EMAIL],
        subject: `Word Rumble race ${game.code}: ${game.title}`,
        html,
        text: `Word Rumble race ${game.code} (${game.title})\nJoin: ${join}\nHost screen: ${hostScreen}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("Race email failed:", res.status);
    return res.ok;
  } catch (err) {
    console.error("Race email failed:", err instanceof Error ? err.name : "unknown");
    return false;
  }
}

/** This site's address as the browser sees it (for links in emails). */
export function siteBaseFrom(headers: Headers): string {
  const configured = (env().NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  const proto = headers.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : configured;
}
