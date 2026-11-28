import { requirePlayer } from "@/server/auth";
import { checkIn, findGame } from "@/server/engine";
import { json, normalizeCode, route } from "@/server/http";

type Ctx = { params: Promise<{ code: string }> };

/** A racer taps Ready: for the next hurdle, or to continue after a pause. */
export const POST = route<Ctx>(async (req, ctx, db) => {
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  const player = await requirePlayer(db, req, game);
  await checkIn(db, game.id, player.id);
  return json({ ok: true });
});
