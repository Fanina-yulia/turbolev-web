import { requireRole } from "@/lib/auth";
import { explainPhrase, UpstreamError } from "@/lib/lesson-service";

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  let text = "";
  try {
    const body = (await req.json()) as { text?: string };
    text = (body.text ?? "").trim();
  } catch {
    // handled below
  }
  if (!text) return Response.json({ error: "bad_request" }, { status: 400 });

  try {
    return Response.json({ explanationUk: await explainPhrase(text) });
  } catch (err) {
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    throw err;
  }
}
