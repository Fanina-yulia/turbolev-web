import { gte } from "drizzle-orm";
import { getDb } from "@/db";
import { modelUsage } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { kyivDate, kyivMonth } from "@/lib/usage";

export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req, "admin");
  if (session instanceof Response) return session;

  const now = new Date();
  const horizon = new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000);
  const db = await getDb();
  const rows = await db.select().from(modelUsage).where(gte(modelUsage.at, horizon));

  const today = kyivDate(now);
  const month = kyivMonth(now);

  let todayUsd = 0;
  let monthUsd = 0;
  const byKind = new Map<string, number>();
  const byDay = new Map<string, number>();
  for (const r of rows) {
    const day = kyivDate(r.at);
    if (day === today) todayUsd += r.costUsd;
    if (kyivMonth(r.at) === month) {
      monthUsd += r.costUsd;
      byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + r.costUsd);
    }
    byDay.set(day, (byDay.get(day) ?? 0) + r.costUsd);
  }

  const last14Days = [...byDay.entries()]
    .map(([date, usd]) => ({ date, usd: Number(usd.toFixed(4)) }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  return Response.json({
    todayUsd: Number(todayUsd.toFixed(4)),
    monthUsd: Number(monthUsd.toFixed(4)),
    byKind: [...byKind.entries()].map(([kind, usd]) => ({ kind, usd: Number(usd.toFixed(4)) })),
    last14Days,
  });
}
