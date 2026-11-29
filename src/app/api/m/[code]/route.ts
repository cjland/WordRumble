import { ApiError } from "@/lib/errors";
import { isHost } from "@/server/auth";
import { json, route } from "@/server/http";
import { findRivalry, isMember, matchupData } from "@/server/matchups";
import { getProfile } from "@/server/profiles";

type Ctx = { params: Promise<{ code: string }> };

/** A matchup's history and current race. Open to its members (by this phone's profile) and the host. */
export const GET = route<Ctx>(async (req, ctx, db) => {
  const code = (await ctx.params).code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const r = await findRivalry(db, code);
  if (!r) throw new ApiError("NOT_FOUND", "We couldn't find that matchup.");
  const profile = await getProfile(db, req);
  const member = await isMember(db, r.id, profile?.id);
  const host = await isHost(db, req);
  if (!member && !host) throw new ApiError("FORBIDDEN", "This matchup is only for the people in it. Play a race with them on this phone first.");
  return json(await matchupData(db, r, member ? profile!.id : null, member || host));
});
