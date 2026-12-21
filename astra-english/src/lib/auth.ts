import { jwtVerify, SignJWT } from "jose";

export type Role = "student" | "admin";

const SESSION_DAYS = 90;

function secret(): Uint8Array {
  const value = process.env.AUTH_SECRET;
  if (!value) throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(value);
}

export async function createSession(role: Role): Promise<string> {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

export async function verifySession(
  token: string,
): Promise<{ role: Role } | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.role === "student" || payload.role === "admin") {
      return { role: payload.role };
    }
    return null;
  } catch {
    return null;
  }
}

export function sessionCookie(token: string): string {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function tokenFromRequest(req: Request): string | null {
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)session=([^;]+)/);
  return match ? match[1] : null;
}

export async function requireRole(
  req: Request,
  role?: "admin",
): Promise<{ role: Role } | Response> {
  const token = tokenFromRequest(req);
  const session = token ? await verifySession(token) : null;
  if (!session) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  if (role === "admin" && session.role !== "admin") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  return session;
}
