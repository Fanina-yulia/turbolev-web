import { requireRole } from "@/lib/auth";
import { BudgetBlockedError, UpstreamError } from "@/lib/errors";
import { getWordAudio } from "@/lib/vocab";

/** Synthesizes pronunciation audio for a dictionary word or example phrase. */
export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  let body: { text?: string };
  try {
    body = (await req.json()) as { text?: string };
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  if (typeof body.text !== "string" || !body.text.trim()) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  try {
    const audioB64 = await getWordAudio(body.text);
    return Response.json({ audioB64 });
  } catch (err) {
    if (err instanceof BudgetBlockedError) {
      return Response.json({ error: "budget_blocked", status: err.status }, { status: 429 });
    }
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    if (err instanceof Error && err.message === "bad_request") {
      return Response.json({ error: "bad_request" }, { status: 400 });
    }
    throw err;
  }
}
