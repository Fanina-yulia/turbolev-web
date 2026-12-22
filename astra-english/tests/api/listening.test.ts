import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/listening/route";
import { createSession, sessionCookie } from "@/lib/auth";
import { getListeningUnits } from "@/lib/curriculum-listening";

/**
 * Smoke tests for the Listening Academy API route (Q16 of "Черга
 * автоматизації"). This route touches no database — it's a thin,
 * auth-gated wrapper around `getListeningUnits`/`getListeningUnit` — so it's
 * cheap to exercise directly with a real signed session cookie, the same way
 * the route itself reads it via `requireRole`.
 */
async function authedRequest(url: string): Promise<Request> {
  const token = await createSession("student");
  const cookie = sessionCookie(token).split(";")[0]; // "session=<token>"
  return new Request(url, { headers: { cookie } });
}

describe("GET /api/listening", () => {
  it("rejects a request with no session", async () => {
    const res = await GET(new Request("http://localhost/api/listening"));
    expect(res.status).toBe(401);
  });

  it("returns a summary for every listening unit, matching the content file", async () => {
    const res = await GET(await authedRequest("http://localhost/api/listening"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { units: { id: string; level: string; kind: string }[] };
    const expected = getListeningUnits();
    expect(body.units).toHaveLength(expected.length);
    const byId = new Map(body.units.map((u) => [u.id, u]));
    for (const u of expected) {
      const summary = byId.get(u.id);
      expect(summary, `${u.id} present in summary`).toBeDefined();
      expect(summary?.level).toBe(u.level);
      expect(summary?.kind).toBe(u.audioScript.kind);
    }
  });

  it("returns a full unit (script + exercises) for a known id", async () => {
    const res = await GET(await authedRequest("http://localhost/api/listening?id=la2-01"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { unit: { id: string; exercises: unknown[] } };
    expect(body.unit.id).toBe("la2-01");
    expect(body.unit.exercises).toHaveLength(5);
  });

  it("404s for an unknown id", async () => {
    const res = await GET(await authedRequest("http://localhost/api/listening?id=zz-99"));
    expect(res.status).toBe(404);
  });
});
