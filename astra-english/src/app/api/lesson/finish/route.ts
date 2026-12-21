import { requireRole } from "@/lib/auth";
import { finishLesson, UpstreamError } from "@/lib/lesson-service";

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  let lessonId = 0;
  try {
    const body = (await req.json()) as { lessonId?: number };
    lessonId = Number(body.lessonId);
  } catch {
    // handled below
  }
  if (!lessonId) return Response.json({ error: "bad_request" }, { status: 400 });

  try {
    const result = await finishLesson(lessonId);
    return Response.json(result);
  } catch (err) {
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    if (err instanceof Error && err.message === "lesson_not_found") {
      return Response.json({ error: "lesson_not_found" }, { status: 404 });
    }
    throw err;
  }
}
