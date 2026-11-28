import { sql } from "drizzle-orm";
import { createDb } from "@/db/client";
import { env, envProblems } from "@/lib/env";
import { json } from "@/server/http";

/** Liveness + configuration + database check. Names wrong settings only; never shows values. */
export async function GET() {
  const problems = envProblems();
  if (problems.length) return json({ ok: false, config: "invalid", problems, database: false }, { status: 503 });
  const e = env();
  const handle = createDb(e.DATABASE_URL, e.DATABASE_DRIVER);
  let database = false;
  let databaseError: string | undefined;
  try {
    await handle.db.execute(sql`select 1 from hurdles limit 1`);
    database = true;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    databaseError = /relation .* does not exist/.test(msg)
      ? "connected, but tables are missing: run neon-setup.sql in the Neon SQL Editor"
      : /password authentication|authentication failed/i.test(msg)
        ? "DATABASE_URL credentials were rejected"
        : /ENOTFOUND|getaddrinfo/i.test(msg)
          ? "DATABASE_URL host not found"
          : "could not connect to the database";
  } finally {
    await handle.close().catch(() => {});
  }
  const ok = database && !databaseError;
  return json({ ok, config: "valid", database, ...(databaseError ? { databaseError } : {}) }, { status: ok ? 200 : 503 });
}
