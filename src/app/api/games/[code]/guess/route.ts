import { z } from "zod";
import { requirePlayer } from "@/server/auth";
import { findGame, submitGuess } from "@/server/engine";
import { json, normalizeCode, readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({
  idx: z.number().int().min(0).max(4),
  row: z.number().int().min(0).max(5),
  word: z.string().regex(/^[A-Za-z]{5}$/),
});

export const POST = route<Ctx>(async (req, ctx, db) => {
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  const player = await requirePlayer(db, req, game);
  await rateLimit(db, `guess:${player.id}`, 90, 60);
  const input = await readJson(req, body);
  return json(await submitGuess(db, game.id, player.id, input));
});
