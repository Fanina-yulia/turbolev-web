import { requireRole } from "@/lib/auth";
import { getDueCards } from "@/lib/vocab";

export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;
  return Response.json({ cards: await getDueCards() });
}
