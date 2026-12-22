import { requireRole } from "@/lib/auth";
import { getListeningUnit, getListeningUnits } from "@/lib/curriculum-listening";

export type ListeningUnitSummary = {
  id: string;
  level: string;
  title: string;
  titleUk: string;
  topic: string;
  kind: "dialogue" | "monologue";
  lineCount: number;
};

/**
 * Powers the "Аудіювання" (Listening Academy) section — Q16 of "Черга
 * автоматизації". This is a separate, parallel track from the speaking
 * curriculum (`/api/plan`): no unit_progress row is read or written here, so
 * browsing listening units never affects the main lesson progression.
 *
 * - `GET /api/listening` returns a lightweight summary of every unit, for the
 *   level-grouped list page.
 * - `GET /api/listening?id=la2-01` returns one full unit (script + exercises)
 *   for the player.
 */
export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const url = new URL(req.url);
  const id = url.searchParams.get("id");

  if (id) {
    try {
      const unit = getListeningUnit(id);
      return Response.json({ unit });
    } catch {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
  }

  const units: ListeningUnitSummary[] = getListeningUnits().map((u) => ({
    id: u.id,
    level: u.level,
    title: u.title,
    titleUk: u.titleUk,
    topic: u.topic,
    kind: u.audioScript.kind,
    lineCount: u.audioScript.lines.length,
  }));

  return Response.json({ units });
}
