import { requireRole } from "@/lib/auth";
import {
  checkDictationItem,
  getDictationAudio,
  submitWriting,
  UpstreamError,
} from "@/lib/lesson-service";

type Body =
  | { lessonId: number; action: "dictation-audio"; index: number }
  | { lessonId: number; action: "dictation-check"; index: number; studentAnswer: string }
  | { lessonId: number; action: "submit"; ownSentence: string };

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return Response.json({ error: "bad_request" }, { status: 400 });
  }
  if (!body.lessonId) return Response.json({ error: "bad_request" }, { status: 400 });

  try {
    if (body.action === "dictation-audio") {
      if (typeof body.index !== "number") {
        return Response.json({ error: "bad_request" }, { status: 400 });
      }
      const audioB64 = await getDictationAudio(body.lessonId, body.index);
      return Response.json({ audioB64 });
    }
    if (body.action === "dictation-check") {
      if (typeof body.index !== "number" || typeof body.studentAnswer !== "string") {
        return Response.json({ error: "bad_request" }, { status: 400 });
      }
      const result = await checkDictationItem(body.lessonId, body.index, body.studentAnswer);
      return Response.json(result);
    }
    if (body.action === "submit") {
      if (typeof body.ownSentence !== "string" || body.ownSentence.trim().length === 0) {
        return Response.json({ error: "bad_request" }, { status: 400 });
      }
      const result = await submitWriting(body.lessonId, body.ownSentence);
      return Response.json(result);
    }
    return Response.json({ error: "bad_request" }, { status: 400 });
  } catch (err) {
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    if (err instanceof Error && (err.message === "lesson_not_found" || err.message === "bad_index")) {
      return Response.json({ error: err.message }, { status: err.message === "bad_index" ? 400 : 404 });
    }
    throw err;
  }
}
