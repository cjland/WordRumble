import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import type { DB } from "@/db/client";
import type { Game, Player } from "@/db/schema";
import { getPlayer, setPlayerCookie } from "./auth";
import { joinGame, linkProfile } from "./engine";
import { setProfileCookie, upsertProfile } from "./profiles";

/**
 * Joins `game` as this phone's player with the given name and racer, linking the phone's
 * profile. Returns the cookies to set on the response.
 */
export async function joinAs(
  db: DB,
  req: NextRequest,
  game: Game,
  who: { name: string; piece: string },
): Promise<{ player: Player; apply: (res: NextResponse) => void }> {
  const existing = await getPlayer(db, req, game);
  const { player, token } = await joinGame(db, game, who, existing);
  const { profile, token: profileToken } = await upsertProfile(db, req, { name: player.displayName, piece: player.piece });
  if (player.profileId !== profile.id) await linkProfile(db, player.id, profile.id);
  return {
    player,
    apply: (res) => {
      if (token) setPlayerCookie(res, game.code, token);
      if (profileToken) setProfileCookie(res, profileToken);
    },
  };
}
