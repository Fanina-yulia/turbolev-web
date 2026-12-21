import { getDb } from "@/db";
import { unitProgress } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { getSetting } from "@/lib/config";
import { getUnits } from "@/lib/curriculum";

export type PlanUnit = {
  id: string;
  level: string;
  title: string;
  titleUk: string;
  status: "passed" | "current" | "locked";
  bestScore: number | null;
};

/**
 * Powers the "План навчання" page: every curriculum unit with its state —
 * passed (✓, from unit_progress), current (highlighted, from the
 * currentUnitId setting), or locked (🔒, not reached yet).
 */
export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const db = await getDb();
  const progressRows = await db.select().from(unitProgress);
  const passedById = new Map(progressRows.map((r) => [r.unitId, r]));

  const currentUnitId = (await getSetting<string>("currentUnitId")) ?? "a2-01";

  const units: PlanUnit[] = getUnits().map((u) => {
    const progress = passedById.get(u.id);
    const status: PlanUnit["status"] =
      progress?.passed ? "passed" : u.id === currentUnitId ? "current" : "locked";
    return {
      id: u.id,
      level: u.level,
      title: u.title,
      titleUk: u.titleUk,
      status,
      bestScore: progress?.bestScore ?? null,
    };
  });

  return Response.json({ units, currentUnitId });
}
