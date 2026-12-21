import { createHash, timingSafeEqual } from "node:crypto";
import { createSession, sessionCookie, type Role } from "@/lib/auth";
import { getSetting, setSetting } from "@/lib/config";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

type Failures = { count: number; firstAt: number };

/** Constant-time comparison that does not leak length either. */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export async function POST(req: Request): Promise<Response> {
  let password = "";
  try {
    const body = (await req.json()) as { password?: string };
    password = body.password ?? "";
  } catch {
    // leave password empty
  }

  const now = Date.now();
  const failures = ((await getSetting<Failures>("loginFailures")) ?? {
    count: 0,
    firstAt: now,
  }) as Failures;
  const inWindow = now - failures.firstAt < WINDOW_MS;
  if (inWindow && failures.count >= MAX_FAILURES) {
    return Response.json(
      { error: "rate_limited", promptUk: "Забагато спроб. Зачекай 15 хвилин і спробуй ще раз." },
      { status: 429 },
    );
  }

  let role: Role | null = null;
  if (password && safeEqual(password, process.env.ADMIN_PASSWORD ?? "")) role = "admin";
  else if (password && safeEqual(password, process.env.STUDENT_PASSWORD ?? "")) role = "student";

  if (!role) {
    const next: Failures = inWindow
      ? { count: failures.count + 1, firstAt: failures.firstAt }
      : { count: 1, firstAt: now };
    await setSetting("loginFailures", next);
    return Response.json({ error: "wrong_password" }, { status: 401 });
  }

  await setSetting("loginFailures", { count: 0, firstAt: now });
  const token = await createSession(role);
  return Response.json(
    { role },
    { status: 200, headers: { "set-cookie": sessionCookie(token) } },
  );
}
