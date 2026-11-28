import { cleanupHostSessions, requireHost } from "@/server/auth";
import { deleteExpired } from "@/server/engine";
import { json, route } from "@/server/http";
import { cleanupRateLimits } from "@/server/rateLimit";

export const POST = route(async (req, _ctx, db) => {
  await requireHost(db, req);
  await deleteExpired(db);
  await cleanupHostSessions(db);
  await cleanupRateLimits(db);
  return json({ ok: true });
});
