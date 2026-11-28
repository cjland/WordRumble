import { isHost } from "@/server/auth";
import { json, route } from "@/server/http";

export const GET = route(async (req, _ctx, db) => json({ host: await isHost(db, req) }));
