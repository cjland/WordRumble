import { isHost } from "@/server/auth";
import { json, route } from "@/server/http";
import { listMatchups } from "@/server/matchups";
import { getProfile } from "@/server/profiles";

/** This phone's matchups (by its profile). The host sees all of them with ?all=1. */
export const GET = route(async (req, _ctx, db) => {
  if (req.nextUrl.searchParams.get("all") === "1" && (await isHost(db, req))) {
    return json({ me: null, matchups: await listMatchups(db, null) });
  }
  const profile = await getProfile(db, req);
  if (!profile) return json({ me: null, matchups: [] });
  return json({ me: { name: profile.name, piece: profile.piece }, matchups: await listMatchups(db, profile.id) });
});
