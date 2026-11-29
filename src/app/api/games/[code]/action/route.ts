import { z } from "zod";
import { ApiError } from "@/lib/errors";
import { requireController } from "@/server/context";
import { demoToolsEnabled } from "@/lib/env";
import { addDemoBots, closeRace, createRematch, endHurdle, endRace, pauseRace, proceedNow, resumeRace, findGame, removePlayer, startRace } from "@/server/engine";
import { json, normalizeCode, readJson, route } from "@/server/http";

type Ctx = { params: Promise<{ code: string }> };
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), allowUnready: z.boolean().default(false) }),
  z.object({ action: z.literal("end") }),
  z.object({ action: z.literal("close") }),
  z.object({ action: z.literal("endHurdle") }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("proceed") }),
  z.object({ action: z.literal("rematch") }),
  z.object({ action: z.literal("demo") }),
  z.object({ action: z.literal("remove"), playerId: z.string().uuid() }),
]);

export const POST = route<Ctx>(async (req, ctx, db) => {
  const game = await findGame(db, normalizeCode((await ctx.params).code));
  await requireController(db, req, game);
  const input = await readJson(req, body);
  switch (input.action) {
    case "start":
      await startRace(db, game.id, { allowUnready: input.allowUnready });
      return json({ ok: true });
    case "close":
      await closeRace(db, game.id);
      return json({ ok: true });
    case "end":
      await endRace(db, game.id);
      return json({ ok: true });
    case "pause":
      await pauseRace(db, game.id);
      return json({ ok: true });
    case "resume":
      await resumeRace(db, game.id);
      return json({ ok: true });
    case "proceed":
      await proceedNow(db, game.id);
      return json({ ok: true });
    case "endHurdle":
      await endHurdle(db, game.id);
      return json({ ok: true });
    case "rematch": {
      const next = await createRematch(db, game);
      return json({ ok: true, code: next.code });
    }
    case "demo":
      if (!demoToolsEnabled()) throw new ApiError("FORBIDDEN", "Demo players are turned off.");
      await addDemoBots(db, game, 3);
      return json({ ok: true });
    case "remove":
      await removePlayer(db, game, input.playerId);
      return json({ ok: true });
  }
});
