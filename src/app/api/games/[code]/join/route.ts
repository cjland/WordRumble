import { z } from "zod";
import { getPlayer, playerTokenFrom, setPlayerCookie } from "@/server/auth";
import { findGame, joinGame, linkProfile } from "@/server/engine";
import { setProfileCookie, upsertProfile } from "@/server/profiles";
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
  const name = cleanText(input.name, 20);
  const { player, token } = await joinGame(db, game, { name, piece: input.piece }, existing);
  // Remember this phone's player (name + racer) for next time and for matchup stats.
  const { profile, token: profileToken } = await upsertProfile(db, req, { name: player.displayName, piece: player.piece });
  if (player.profileId !== profile.id) await linkProfile(db, player.id, profile.id);
  const res = json({ playerId: player.id, name: player.displayName });
  if (token) setPlayerCookie(res, code, token);
  if (profileToken) setProfileCookie(res, profileToken);
  return res;
});
