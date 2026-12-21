import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { learnerProfile, lessons, vocabulary } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getSetting } from "@/lib/config";
import { getUnits } from "@/lib/curriculum";
import { kyivDate } from "@/lib/usage";

export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const db = await getDb();
  const profiles = await db
    .select()
    .from(learnerProfile)
    .orderBy(desc(learnerProfile.id))
    .limit(1);
  const finished = await db.select().from(lessons).where(eq(lessons.status, "finished"));
  const words = await db.select({ id: vocabulary.id }).from(vocabulary);

  const currentUnitId = (await getSetting<string>("currentUnitId")) ?? "a2-01";
  const idx = getUnits().findIndex((u) => u.id === currentUnitId);
  const unitsDone = idx > 0 ? idx : 0;

  const minutes = new Map<string, number>();
  for (const l of finished) {
    if (!l.finishedAt) continue;
    const mins = Math.round((l.finishedAt.getTime() - l.startedAt.getTime()) / 60000);
    if (mins <= 0) continue;
    const day = kyivDate(l.finishedAt);
    minutes.set(day, (minutes.get(day) ?? 0) + mins);
  }
  const minutesByDay = [...minutes.entries()]
    .map(([date, m]) => ({ date, minutes: m }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  return Response.json({
    level: profiles[0]?.level ?? null,
    unitsDone,
    lessons: finished.filter((l) => l.mode !== "diagnostic").length,
    words: words.length,
    minutesByDay,
  });
}
