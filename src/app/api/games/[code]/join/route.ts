import { z } from "zod";
import { getPlayer, playerTokenFrom, setPlayerCookie } from "@/server/auth";
import { findGame, joinGame } from "@/server/engine";
import { clientIp, json, normalizeCode, readJson, route } from "@/server/http";
import { rateLimit } from "@/server/rateLimit";
import { cleanText } from "@/lib/text";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ name: z.string().max(100), piece: z.string().max(20) });

export const POST = route<Ctx>(async (req, ctx, db) => {
  const code = normalizeCode((await ctx.params).code);
  const game = await findGame(db, code);
  if (!playerTokenFrom(req, code)) await rateLimit(db, `join:${clientIp(req)}`, 30, 60);
  const input = await readJson(req, body);
  const existing = await getPlayer(db, req, game);
  const { player, token } = await joinGame(db, game, { name: cleanText(input.name, 20), piece: input.piece }, existing);
  const res = json({ playerId: player.id, name: player.displayName });
  if (token) setPlayerCookie(res, code, token);
  return res;
});
