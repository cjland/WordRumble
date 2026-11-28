import { requireHost } from "@/server/auth";
import { deleteGame, findGame } from "@/server/engine";
import { json, normalizeCode, route } from "@/server/http";

type Ctx = { params: Promise<{ code: string }> };

export const DELETE = route<Ctx>(async (req, ctx, db) => {
  await requireHost(db, req);
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  await deleteGame(db, game.id);
  return json({ ok: true });
});
