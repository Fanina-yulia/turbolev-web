import type OpenAI from "openai";
import { beforeEach, describe, expect, it } from "vitest";
import { setSetting } from "@/lib/config";
import { BudgetBlockedError, UpstreamError } from "@/lib/errors";
import { setOpenAIClientForTests } from "@/lib/openai";
import { getWordAudio } from "@/lib/vocab";

/** Minimal fake OpenAI client covering only the TTS call getWordAudio makes. */
function fakeOpenAI(speech?: () => Promise<{ arrayBuffer: () => Promise<ArrayBuffer> }>): OpenAI {
  return {
    audio: {
      speech: {
        create: speech ?? (async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })),
      },
    },
  } as unknown as OpenAI;
}

/**
 * The 🔊 pronunciation button in the Словник calls getWordAudio for a word or
 * example phrase. It must respect the same daily/monthly spend cap as lessons,
 * never crash the page on a transient OpenAI failure, and reject unreasonable
 * input rather than forwarding it blindly to the TTS API.
 */
describe("getWordAudio", () => {
  beforeEach(async () => {
    // Reset to the generous default caps before every test so earlier tests'
    // (tiny, real) recorded spend never spills into a later test's budget check.
    await setSetting("caps", { dayUsd: 1.0, monthUsd: 25.0 });
  });

  it("returns base64 audio for a single word", async () => {
    setOpenAIClientForTests(fakeOpenAI());
    const b64 = await getWordAudio("coffee");
    expect(typeof b64).toBe("string");
    expect(b64.length).toBeGreaterThan(0);
    expect(() => Buffer.from(b64, "base64")).not.toThrow();
  });

  it("also works for a longer example phrase/sentence", async () => {
    setOpenAIClientForTests(fakeOpenAI());
    const b64 = await getWordAudio("Can I have a cup of coffee, please?");
    expect(typeof b64).toBe("string");
    expect(b64.length).toBeGreaterThan(0);
  });

  it("trims whitespace and rejects empty text", async () => {
    await expect(getWordAudio("   ")).rejects.toThrow("bad_request");
  });

  it("rejects text far longer than any real word or example sentence", async () => {
    await expect(getWordAudio("a".repeat(500))).rejects.toThrow("bad_request");
  });

  it("throws BudgetBlockedError without calling TTS once the monthly cap is reached", async () => {
    await setSetting("caps", { dayUsd: 1.0, monthUsd: 0 });
    let called = false;
    setOpenAIClientForTests(
      fakeOpenAI(async () => {
        called = true;
        return { arrayBuffer: async () => new ArrayBuffer(8) };
      }),
    );
    await expect(getWordAudio("coffee")).rejects.toBeInstanceOf(BudgetBlockedError);
    expect(called).toBe(false);
  });

  it("throws UpstreamError when the TTS call itself fails", async () => {
    setOpenAIClientForTests(
      fakeOpenAI(async () => {
        throw new Error("network down");
      }),
    );
    await expect(getWordAudio("coffee")).rejects.toBeInstanceOf(UpstreamError);
  });
});
