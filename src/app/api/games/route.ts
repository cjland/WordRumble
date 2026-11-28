import { z } from "zod";
import { requireHost } from "@/server/auth";
import { createGame, listGames } from "@/server/engine";
import { json, readJson, route } from "@/server/http";
import { cleanText } from "@/lib/text";

const body = z.object({
  title: z.string().max(60).optional(),
  penaltySeconds: z.number().int().min(0).max(300).default(60),
  words: z.array(z.string().max(10)).max(5).nullish(),
  scoring: z.enum(["time", "tries", "triesTime"]).default("time"),
  secondsPerTry: z.number().int().min(1).max(120).default(10),
  blankKey: z.boolean().default(true),
  sameWords: z.boolean().default(true),
});

export const POST = route(async (req, _ctx, db) => {
  await requireHost(db, req);
  const input = await readJson(req, body);
  const title = cleanText(input.title ?? "", 60) || "Word Rumble";
  const game = await createGame(db, {
    title,
    penaltySeconds: input.penaltySeconds,
    words: input.words ?? null,
    scoring: input.scoring,
    secondsPerTry: input.secondsPerTry,
    blankKey: input.blankKey,
    sameWords: input.sameWords,
  });
  return json({ code: game.code }, { status: 201 });
});

export const GET = route(async (req, _ctx, db) => {
  await requireHost(db, req);
  return json({ games: await listGames(db) });
});
