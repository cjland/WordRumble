import { ApiError } from "@/lib/errors";
import { isHost } from "@/server/auth";
import { createGame, setCaptain } from "@/server/engine";
import { json, route } from "@/server/http";
import { joinAs } from "@/server/joinAs";
import { activeGame, findRivalry, isMember } from "@/server/matchups";
import { getProfile } from "@/server/profiles";
import { rateLimit } from "@/server/rateLimit";

type Ctx = { params: Promise<{ code: string }> };

/**
 * Continue a matchup: joins its race if one is open, otherwise starts a new one with the
 * matchup's last settings (and fresh words). The person who starts it runs it from their phone.
 */
export const POST = route<Ctx>(async (req, ctx, db) => {
  const code = (await ctx.params).code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const r = await findRivalry(db, code);
  if (!r) throw new ApiError("NOT_FOUND", "We couldn't find that matchup.");
  const profile = await getProfile(db, req);
  const member = await isMember(db, r.id, profile?.id);
  if (!member) throw new ApiError("FORBIDDEN", (await isHost(db, req)) ? "Join from a phone that's in this matchup." : "This matchup is only for the people in it.");
  await rateLimit(db, `matchup:${profile!.id}`, 10, 60);

  let game = await activeGame(db, r.id);
  let started = false;
  if (!game) {
    game = await createGame(db, {
      title: r.name,
      penaltySeconds: r.settings.penaltySeconds,
      scoring: r.settings.scoring,
      secondsPerTry: r.settings.secondsPerTry,
      blankKey: r.settings.blankKey,
      sameWords: r.settings.sameWords,
      rivalryId: r.id,
      avoid: r.usedWords,
    });
    started = true;
  }
  if (game.phase !== "LOBBY") {
    // A race is already running: rejoin only if this phone is in it.
    return json({ code: game.code, started: false });
  }
  const { player, apply } = await joinAs(db, req, game, { name: profile!.name, piece: profile!.piece });
  if (started) await setCaptain(db, game.id, player.id);
  const res = json({ code: game.code, started });
  apply(res);
  return res;
});
