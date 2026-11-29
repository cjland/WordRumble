import { z } from "zod";
import { requirePlayer } from "@/server/auth";
import { findGame, giveUp } from "@/server/engine";
import { json, normalizeCode, readJson, route } from "@/server/http";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ idx: z.number().int().min(0).max(4) });

/** Give up on the current hurdle (counts as missed, with the penalty). */
export const POST = route<Ctx>(async (req, ctx, db) => {
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  const player = await requirePlayer(db, req, game);
  const { idx } = await readJson(req, body);
  return json(await giveUp(db, game.id, player.id, idx));
});
