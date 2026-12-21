import { requireRole } from "@/lib/auth";
import {
  diagnosticsTurn,
  finishDiagnostics,
  startDiagnostics,
} from "@/lib/diagnostics";
import { UpstreamError } from "@/lib/lesson-service";

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const audio = form.get("audio");
      if (!(audio instanceof File)) {
        return Response.json({ error: "bad_request" }, { status: 400 });
      }
      const buffer = Buffer.from(await audio.arrayBuffer());
      const result = await diagnosticsTurn(buffer, audio.type || "audio/webm");
      return Response.json(result);
    }

    const body = (await req.json().catch(() => ({}))) as { phase?: string };
    if (body.phase === "finish") {
      return Response.json(await finishDiagnostics());
    }
    return Response.json(await startDiagnostics());
  } catch (err) {
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    if (err instanceof Error && err.message === "diagnostics_not_started") {
      return Response.json({ error: "not_started" }, { status: 400 });
    }
    if (err instanceof Error && err.message === "too_few_answers") {
      return Response.json(
        {
          error: "too_few_answers",
          promptUk: "Дай відповідь хоча б на 4 питання, щоб я могла чесно оцінити рівень 🙂",
        },
        { status: 400 },
      );
    }
    throw err;
  }
}
