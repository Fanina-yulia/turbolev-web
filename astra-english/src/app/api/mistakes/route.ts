import { desc } from "drizzle-orm";
import { getDb } from "@/db";
import { mistakes } from "@/db/schema";
import { requireRole } from "@/lib/auth";

export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const db = await getDb();
  const rows = await db.select().from(mistakes).orderBy(desc(mistakes.id));

  const byCategory = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byCategory.get(row.category) ?? [];
    list.push(row);
    byCategory.set(row.category, list);
  }

  const groups = [...byCategory.entries()]
    .map(([category, items]) => ({
      category,
      items: items.map((m) => ({
        id: m.id,
        original: m.original,
        corrected: m.corrected,
        explanationUk: m.explanationUk,
      })),
    }))
    .sort((a, b) => b.items.length - a.items.length);

  return Response.json({ groups });
}
