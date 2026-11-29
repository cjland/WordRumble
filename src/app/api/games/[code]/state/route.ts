import { and, eq } from "drizzle-orm";
import { players } from "@/db/schema";
import { ApiError } from "@/lib/errors";
import { getPlayer, isHost } from "@/server/auth";
import { canViewDisplay } from "@/server/context";
import { findGame, finishIfAllDone, tickBots } from "@/server/engine";
import { json, normalizeCode, route } from "@/server/http";
import { buildState } from "@/server/state";

type Ctx = { params: Promise<{ code: string }> };
const VIEWS = ["player", "display", "host", "bot"] as const;

export const GET = route<Ctx>(async (req, ctx, db) => {
  const code = normalizeCode((await ctx.params).code);
  const view = (req.nextUrl.searchParams.get("view") ?? "player") as (typeof VIEWS)[number];
  if (!VIEWS.includes(view)) throw new ApiError("VALIDATION", "Unknown view.");
  let game = await findGame(db, code);

  if ((view === "host" || view === "bot") && !(await isHost(db, req))) {
    throw new ApiError("UNAUTHENTICATED", "Please sign in as the host.");
  }
  if (view === "display" && !(await canViewDisplay(db, req, game))) {
    throw new ApiError("FORBIDDEN", "Open the TV display from the host screen to get a valid link.");
  }

  let player = null;
  if (view === "player") {
    player = await getPlayer(db, req, game);
    if (!player) throw new ApiError("UNAUTHENTICATED", "Please join the game first.");
  }
  if (view === "bot") {
    // The host may watch a demo bot's phone, never a real player's (their letters stay private).
    const id = req.nextUrl.searchParams.get("playerId") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError("VALIDATION", "Missing demo player.");
    const [bot] = await db
      .select()
      .from(players)
      .where(and(eq(players.id, id), eq(players.gameId, game.id), eq(players.isBot, true)))
      .limit(1);
    if (!bot) throw new ApiError("NOT_FOUND", "That demo player isn't in this game.");
    player = bot;
  }

  // Host, TV and bot-watch screens move the demo bots along and close a race everyone has finished.
  if (view !== "player" && game.phase === "RACING") {
    await tickBots(db, game);
    await finishIfAllDone(db, game);
    game = await findGame(db, code);
    if (player) [player] = await db.select().from(players).where(eq(players.id, player.id));
  }
  const amHost =
    view === "host" ||
    (view === "player" && ((await isHost(db, req)) || Boolean(player && game.captainPlayerId && player.id === game.captainPlayerId)));
  return json(await buildState(db, game, view === "bot" ? "player" : view, player, amHost));
});
