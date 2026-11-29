import { requirePlayer } from "@/server/auth";
import { isController } from "@/server/context";
import { createRematch, findGame, setCaptain } from "@/server/engine";
import { json, normalizeCode, route } from "@/server/http";
import { joinAs } from "@/server/joinAs";
import { rateLimit } from "@/server/rateLimit";

type Ctx = { params: Promise<{ code: string }> };

/**
 * Anyone who raced can start (or join) the rematch: same settings, new words, same matchup.
 * Whoever starts it becomes its captain and runs it from their phone.
 */
export const POST = route<Ctx>(async (req, ctx, db) => {
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  const me = await requirePlayer(db, req, game);
  await rateLimit(db, `rematch:${me.id}`, 10, 60);
  const next = await createRematch(db, game);
  const { player, apply } = await joinAs(db, req, next, { name: me.displayName, piece: me.piece });
  // The starter runs the rematch (unless the host is on this phone anyway).
  if (!(await isController(db, req, next))) await setCaptain(db, next.id, player.id);
  const res = json({ code: next.code });
  apply(res);
  return res;
});
