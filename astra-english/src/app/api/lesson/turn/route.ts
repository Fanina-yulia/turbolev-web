import { requireRole } from "@/lib/auth";
import { lessonTurn, UpstreamError } from "@/lib/lesson-service";

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  const form = await req.formData();
  const lessonId = Number(form.get("lessonId"));
  const audio = form.get("audio");
  if (!lessonId || !(audio instanceof File)) {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }

  const buffer = Buffer.from(await audio.arrayBuffer());
  try {
    const result = await lessonTurn(lessonId, buffer, audio.type || "audio/webm");
    if (result.kind === "empty") {
      return Response.json({ empty: true, promptUk: result.promptUk });
    }
    return Response.json({
      studentText: result.studentText,
      teacherText: result.teacherText,
      audioB64: result.audioB64,
      wrapUp: result.wrapUp,
    });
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
