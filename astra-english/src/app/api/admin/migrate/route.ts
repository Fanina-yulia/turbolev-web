import { requireRole } from "@/lib/auth";
import { getDb } from "@/db";
import { MIGRATION_SQL } from "@/db/migration";
import { sql } from "drizzle-orm";

/**
 * Applies the bundled schema to the production database. Idempotent:
 * objects that already exist are skipped. Admin-only.
 */
export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req, "admin");
  if (session instanceof Response) return session;

  const db = await getDb();
  const statements = MIGRATION_SQL.split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);

  let applied = 0;
  let skipped = 0;
  for (const statement of statements) {
    try {
      await db.execute(sql.raw(statement));
      applied++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/already exists/i.test(message)) {
        skipped++;
      } else {
        return Response.json({ error: "migration_failed", message }, { status: 500 });
      }
    }
  }
  return Response.json({ ok: true, applied, skipped });
}
