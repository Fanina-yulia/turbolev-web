import { requireRole } from "@/lib/auth";
import { BudgetBlockedError, UpstreamError } from "@/lib/errors";
import { getListeningLineAudio } from "@/lib/listening-audio";

/**
 * Synthesizes spoken audio for one line of a Listening Academy unit's
 * script (Q17 of "Черга автоматизації"). See `lib/listening-audio.ts` for
 * why this generates lazily, per line, rather than a batch pre-render.
 *
 * A published unit's script text never changes, so the response is safe to
 * cache in the student's own browser indefinitely — that's the "don't
 * regenerate every time" half of Q17 that doesn't need a database table.
 */
export async function GET(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const lineParam = url.searchParams.get("line");
  const lineIndex = lineParam === null ? NaN : Number(lineParam);

  if (!id || !Number.isInteger(lineIndex)) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  try {
    const audioB64 = await getListeningLineAudio(id, lineIndex);
    return Response.json(
      { audioB64 },
      { headers: { "Cache-Control": "private, max-age=604800, immutable" } },
    );
  } catch (err) {
    if (err instanceof BudgetBlockedError) {
      return Response.json({ error: "budget_blocked", status: err.status }, { status: 429 });
    }
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    if (err instanceof Error && err.message === "not_found") {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    throw err;
  }
}
