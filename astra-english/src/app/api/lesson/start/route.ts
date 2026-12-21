import { requireRole } from "@/lib/auth";
import { startLesson, UpstreamError } from "@/lib/lesson-service";
import type { Mode } from "@/lib/lesson";

const BUDGET_MESSAGES: Record<string, string> = {
  day_blocked:
    "Денний ліміт занять вичерпано. Новий урок буде доступний завтра — а поки можна повторити слова у словнику.",
  month_blocked:
    "Місячний ліміт занять вичерпано. Попроси тата підняти ліміт в адмінці, або зачекай початку нового місяця.",
};

export async function POST(req: Request): Promise<Response> {
  const session = await requireRole(req);
  if (session instanceof Response) return session;

  let mode: Mode = "free";
  try {
    const body = (await req.json()) as { mode?: Mode };
    if (body.mode && ["free", "intensive", "beginner", "immersion"].includes(body.mode)) {
      mode = body.mode;
    }
  } catch {
    // default mode
  }

  try {
    const result = await startLesson(mode);
    if (result.blocked) {
      return Response.json(
        { error: "budget", message: BUDGET_MESSAGES[result.blocked] },
        { status: 402 },
      );
    }
    const { blocked: _blocked, ...payload } = result;
    return Response.json(payload);
  } catch (err) {
    if (err instanceof UpstreamError) {
      return Response.json({ error: "upstream", retry: true }, { status: 502 });
    }
    throw err;
  }
}
