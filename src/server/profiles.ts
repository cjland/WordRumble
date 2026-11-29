import "server-only";
import { eq } from "drizzle-orm";
import type { NextRequest, NextResponse } from "next/server";
import type { DB } from "@/db/client";
import { profiles, type Profile } from "@/db/schema";
import { hashToken, newToken } from "@/lib/crypto";
import { env } from "@/lib/env";

/** A phone's remembered player (name + racer) across races, for matchups and stats. */
export const PROFILE_COOKIE = "hd_profile";
const PROFILE_DAYS = 400;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env().NODE_ENV === "production" && !(env().NEXT_PUBLIC_APP_URL ?? "").startsWith("http://"),
    path: "/",
    maxAge: PROFILE_DAYS * 86400,
  };
}

export async function getProfile(db: DB, req: NextRequest): Promise<Profile | null> {
  const token = req.cookies.get(PROFILE_COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const [p] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.tokenHash, hashToken(token, env().SESSION_SECRET)))
    .limit(1);
  return p ?? null;
}

/**
 * Returns this phone's profile, updated with the name/racer just used, creating one (and a cookie
 * to set on the response) the first time.
 */
export async function upsertProfile(
  db: DB,
  req: NextRequest,
  input: { name: string; piece: string },
): Promise<{ profile: Profile; token: string | null }> {
  const existing = await getProfile(db, req);
  if (existing) {
    const [p] = await db
      .update(profiles)
      .set({ name: input.name, piece: input.piece, lastSeenAt: new Date() })
      .where(eq(profiles.id, existing.id))
      .returning();
    return { profile: p, token: null };
  }
  const token = newToken();
  const [p] = await db
    .insert(profiles)
    .values({ tokenHash: hashToken(token, env().SESSION_SECRET), name: input.name, piece: input.piece })
    .returning();
  return { profile: p, token };
}

export function setProfileCookie(res: NextResponse, token: string) {
  res.cookies.set(PROFILE_COOKIE, token, cookieOptions());
}
