import { requireRole } from "@/lib/auth";
import { resetDiagnostics } from "@/lib/diagnostics";

/** Admin-only: wipe the placement so the level check can be redone. */
export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req, "admin");
  if (session instanceof Response) return session;
  await resetDiagnostics();
  return Response.json({ ok: true });
}
