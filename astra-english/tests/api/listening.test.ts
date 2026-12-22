import type OpenAI from "openai";
import { beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/listening/route";
import { GET as GET_AUDIO } from "@/app/api/listening/audio/route";
import { createSession, sessionCookie } from "@/lib/auth";
import { setSetting } from "@/lib/config";
import { getListeningUnits } from "@/lib/curriculum-listening";
import { setOpenAIClientForTests } from "@/lib/openai";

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

/** `GET /api/listening/audio` — Q17 of "Черга автоматизації". */
describe("GET /api/listening/audio", () => {
  beforeEach(async () => {
    await setSetting("caps", { dayUsd: 1.0, monthUsd: 25.0 });
    setOpenAIClientForTests({
      audio: { speech: { create: async () => ({ arrayBuffer: async () => new ArrayBuffer(8) }) } },
    } as unknown as OpenAI);
  });

  it("rejects a request with no session", async () => {
    const res = await GET_AUDIO(new Request("http://localhost/api/listening/audio?id=la2-01&line=0"));
    expect(res.status).toBe(401);
  });

  it("400s when id or line is missing", async () => {
    const res = await GET_AUDIO(await authedRequest("http://localhost/api/listening/audio?id=la2-01"));
    expect(res.status).toBe(400);
  });

  it("returns base64 audio for a known unit/line, cacheable by the browser", async () => {
    const res = await GET_AUDIO(await authedRequest("http://localhost/api/listening/audio?id=la2-01&line=0"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("immutable");
    const body = (await res.json()) as { audioB64: string };
    expect(body.audioB64.length).toBeGreaterThan(0);
  });

  it("404s for an unknown unit id", async () => {
    const res = await GET_AUDIO(await authedRequest("http://localhost/api/listening/audio?id=zz-99&line=0"));
    expect(res.status).toBe(404);
  });

  it("404s for an out-of-range line index", async () => {
    const res = await GET_AUDIO(await authedRequest("http://localhost/api/listening/audio?id=la2-01&line=999"));
    expect(res.status).toBe(404);
  });

  it("429s once the monthly budget is blocked", async () => {
    await setSetting("caps", { dayUsd: 1.0, monthUsd: 0 });
    const res = await GET_AUDIO(await authedRequest("http://localhost/api/listening/audio?id=la2-01&line=0"));
    expect(res.status).toBe(429);
  });
});
