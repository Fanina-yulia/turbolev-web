import { requireRole } from "@/lib/auth";
import { reviewCard } from "@/lib/vocab";

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  let flashcardId = 0;
  let rating = 0;
  try {
    const body = (await req.json()) as { flashcardId?: number; rating?: number };
    flashcardId = Number(body.flashcardId);
    rating = Number(body.rating);
  } catch {
    // handled below
  }
  if (!flashcardId || ![1, 2, 3, 4].includes(rating)) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  try {
    const { nextDue } = await reviewCard(flashcardId, rating as 1 | 2 | 3 | 4);
    return Response.json({ nextDue: nextDue.toISOString() });
  } catch (err) {
    if (err instanceof Error && err.message === "card_not_found") {
      return Response.json({ error: "card_not_found" }, { status: 404 });
    }
    throw err;
  }
}
