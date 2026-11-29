import { getPlayer } from "@/server/auth";
import { findGame } from "@/server/engine";
import { getProfile } from "@/server/profiles";
import { json, normalizeCode, route } from "@/server/http";

type Ctx = { params: Promise<{ code: string }> };

/** Public: what the join screen needs (and whether this phone is already in). */
export const GET = route<Ctx>(async (req, ctx, db) => {
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  const me = await getPlayer(db, req, game);
  const profile = await getProfile(db, req);
  return json({
    code: game.code,
    title: game.title,
    phase: game.phase,
    me: me && me.active ? { name: me.displayName, piece: me.piece } : null,
    // Prefill the join form with this phone's remembered player.
    profile: profile ? { name: profile.name, piece: profile.piece } : null,
  });
});
