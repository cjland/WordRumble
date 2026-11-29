import { z } from "zod";
import { after } from "next/server";
import { emailEnabled } from "@/lib/env";
import { requireHost } from "@/server/auth";
import { emailRaceToHost, siteBaseFrom } from "@/server/email";
import { createGame, listGames } from "@/server/engine";
import { json, readJson, route } from "@/server/http";
import { cleanText } from "@/lib/text";

const body = z.object({
  title: z.string().max(60).optional(),
  penaltySeconds: z.number().int().min(0).max(300).default(60),
  words: z.array(z.string().max(10)).max(5).nullish(),
  scoring: z.enum(["time", "tries", "triesTime"]).default("tries"),
  secondsPerTry: z.number().int().min(1).max(120).default(10),
  blankKey: z.boolean().default(false),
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
  // Optionally email the host the code and links (to forward to the other players).
  const emailed = emailEnabled();
  if (emailed) {
    const base = siteBaseFrom(req.headers);
    after(() => emailRaceToHost(game, base));
  }
  return json({ code: game.code, emailed }, { status: 201 });
});

export const GET = route(async (req, _ctx, db) => {
  await requireHost(db, req);
  return json({ games: await listGames(db) });
});
