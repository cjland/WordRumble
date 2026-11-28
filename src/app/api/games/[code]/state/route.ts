import { ApiError } from "@/lib/errors";
import { getPlayer, isHost } from "@/server/auth";
import { canViewDisplay } from "@/server/context";
import { findGame, finishIfAllDone, tickBots } from "@/server/engine";
import { json, normalizeCode, route } from "@/server/http";
import { buildState } from "@/server/state";

type Ctx = { params: Promise<{ code: string }> };

export const GET = route<Ctx>(async (req, ctx, db) => {
  const code = normalizeCode((await ctx.params).code);
  const view = req.nextUrl.searchParams.get("view") ?? "player";
  if (view !== "player" && view !== "display" && view !== "host") throw new ApiError("VALIDATION", "Unknown view.");
  let game = await findGame(db, code);

  if (view === "host" && !(await isHost(db, req))) throw new ApiError("UNAUTHENTICATED", "Please sign in as the host.");
  if (view === "display" && !(await canViewDisplay(db, req, game))) {
    throw new ApiError("FORBIDDEN", "Open the TV display from the host screen to get a valid link.");
  }
  const player = view === "player" ? await getPlayer(db, req, game) : null;
  if (view === "player" && !player) throw new ApiError("UNAUTHENTICATED", "Please join the game first.");

  // Host and TV screens move the demo bots along and close a race everyone has finished.
  if (view !== "player" && game.phase === "RACING") {
    await tickBots(db, game);
    await finishIfAllDone(db, game);
    game = await findGame(db, code);
  }
  return json(await buildState(db, game, view, player));
});
