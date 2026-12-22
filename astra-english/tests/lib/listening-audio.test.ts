import type OpenAI from "openai";
import { beforeEach, describe, expect, it } from "vitest";
import { setSetting } from "@/lib/config";
import { BudgetBlockedError, UpstreamError } from "@/lib/errors";
import { getListeningLineAudio } from "@/lib/listening-audio";
import { setOpenAIClientForTests } from "@/lib/openai";

/** Minimal fake OpenAI client covering only the TTS call getListeningLineAudio makes; records the voice/input it was asked to speak. */
function fakeOpenAI(calls: { voice: string; input: string }[]): OpenAI {
  return {
    audio: {
      speech: {
        create: async (opts: { voice: string; input: string }) => {
          calls.push({ voice: opts.voice, input: opts.input });
          return { arrayBuffer: async () => new ArrayBuffer(8) };
        },
      },
    },
  } as unknown as OpenAI;
}

/**
 * `GET /api/listening/audio` (Q17 of "Черга автоматизації") synthesizes one
 * line of a Listening Academy unit's script, reusing the same daily/monthly
 * spend cap as the rest of the app, falling back gracefully when the TTS
 * call itself fails, and picking a distinct voice per speaker in a dialogue.
 */
describe("getListeningLineAudio", () => {
  beforeEach(async () => {
    await setSetting("caps", { dayUsd: 1.0, monthUsd: 25.0 });
  });

  it("returns base64 audio for a known unit/line", async () => {
    const calls: { voice: string; input: string }[] = [];
    setOpenAIClientForTests(fakeOpenAI(calls));
    const b64 = await getListeningLineAudio("la2-01", 0);
    expect(typeof b64).toBe("string");
    expect(b64.length).toBeGreaterThan(0);
    expect(() => Buffer.from(b64, "base64")).not.toThrow();
    expect(calls).toHaveLength(1);
  });

  it("uses a different voice for each speaker in a dialogue", async () => {
    const calls: { voice: string; input: string }[] = [];
    setOpenAIClientForTests(fakeOpenAI(calls));
    // la2-01 "Ordering a coffee" is a barista/customer dialogue (Q12's example unit).
    await getListeningLineAudio("la2-01", 0);
    await getListeningLineAudio("la2-01", 1);
    expect(calls).toHaveLength(2);
    expect(calls[0].voice).not.toBe(calls[1].voice);
  });

  it("rejects an unknown unit id", async () => {
    setOpenAIClientForTests(fakeOpenAI([]));
    await expect(getListeningLineAudio("zz-99", 0)).rejects.toThrow("not_found");
  });

  it("rejects an out-of-range line index", async () => {
    setOpenAIClientForTests(fakeOpenAI([]));
    await expect(getListeningLineAudio("la2-01", 9999)).rejects.toThrow("not_found");
  });

  it("rejects a negative line index without calling TTS", async () => {
    const calls: { voice: string; input: string }[] = [];
    setOpenAIClientForTests(fakeOpenAI(calls));
    await expect(getListeningLineAudio("la2-01", -1)).rejects.toThrow("not_found");
    expect(calls).toHaveLength(0);
  });

  it("throws BudgetBlockedError without calling TTS once the monthly cap is reached", async () => {
    await setSetting("caps", { dayUsd: 1.0, monthUsd: 0 });
    const calls: { voice: string; input: string }[] = [];
    setOpenAIClientForTests(fakeOpenAI(calls));
    await expect(getListeningLineAudio("la2-01", 0)).rejects.toBeInstanceOf(BudgetBlockedError);
    expect(calls).toHaveLength(0);
  });

  it("throws UpstreamError when the TTS call itself fails", async () => {
    setOpenAIClientForTests({
      audio: { speech: { create: async () => { throw new Error("network down"); } } },
    } as unknown as OpenAI);
    await expect(getListeningLineAudio("la2-01", 0)).rejects.toBeInstanceOf(UpstreamError);
  });
});
