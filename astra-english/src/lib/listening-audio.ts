import { getConfig } from "@/lib/config";
import { BudgetBlockedError, UpstreamError } from "@/lib/errors";
import { getListeningUnit, type ListeningUnit } from "@/lib/curriculum-listening";
import { synthesize } from "@/lib/openai";
import { checkBudget, costOf, recordUsage } from "@/lib/usage";

/**
 * Listening Academy audio (Q17 of "Черга автоматизації").
 *
 * Generates real spoken audio for one line of a listening unit's
 * `audioScript`, reusing the exact same TTS pipeline, daily/monthly budget
 * cap and usage ledger as the voice lesson with Emma and the Словник's 🔊
 * button (`getWordAudio` in `lib/vocab.ts`) — nothing new is added to the
 * spend-tracking side.
 *
 * Why per-line, on demand, instead of a batch job that pre-renders every
 * unit's audio ahead of time: this runs from an automated session that has
 * no access to `OPENAI_API_KEY` or the production `DATABASE_URL` (both stay
 * only in Vercel's project environment, by design), so there is no way to
 * run a bulk generation pass or check real spend from there, and no durable
 * file/blob storage is provisioned for this project to cache pre-rendered
 * files across deploys. Generating each line lazily, the first time a real
 * visitor plays it, re-uses infrastructure that already exists and is
 * already deployed (the same budget guard and `model_usage` ledger), so
 * nothing here needs a new migration. The API route layers browser-level
 * HTTP caching on top (`Cache-Control: immutable`), since a published
 * unit's script text never changes, which avoids re-synthesizing the same
 * line for the same visitor on every replay.
 */

// A small rotation of distinct built-in OpenAI TTS voices, used whenever a
// speaker in the audioScript doesn't declare its own `voice` (the schema has
// had that optional field since Q12). Indexed by the speaker's position in
// `audioScript.speakers`, so a two-person dialogue always sounds like two
// different people without requiring every unit's content to be edited.
const VOICE_ROTATION = ["marin", "cedar", "alloy", "nova"] as const;

function voiceForSpeaker(unit: ListeningUnit, speakerId: string, defaultVoice: string): string {
  const speakers = unit.audioScript.speakers;
  const idx = speakers.findIndex((s) => s.id === speakerId);
  if (idx < 0) throw new Error("not_found");
  const declared = speakers[idx].voice;
  if (declared) return declared;
  if (unit.audioScript.kind === "monologue") return defaultVoice;
  return VOICE_ROTATION[idx % VOICE_ROTATION.length];
}

/**
 * Synthesizes one line of a listening unit's script and returns it as
 * base64 mp3, the same shape `getWordAudio` returns for the Словник button.
 * Throws `Error("not_found")` for an unknown unit id or out-of-range line
 * index, `BudgetBlockedError` once the spend cap is reached, and
 * `UpstreamError` if the TTS call itself fails.
 */
export async function getListeningLineAudio(unitId: string, lineIndex: number): Promise<string> {
  let unit: ListeningUnit;
  try {
    unit = getListeningUnit(unitId);
  } catch {
    throw new Error("not_found");
  }

  if (!Number.isInteger(lineIndex) || lineIndex < 0) throw new Error("not_found");
  const line = unit.audioScript.lines[lineIndex];
  if (!line) throw new Error("not_found");

  const budget = await checkBudget();
  if (budget !== "ok") throw new BudgetBlockedError(budget);

  const cfg = await getConfig();
  const voice = voiceForSpeaker(unit, line.speakerId, cfg.voice.name);

  let speech: { audio: Buffer; chars: number };
  try {
    // Always synthesized at normal speed: the player applies the student's
    // chosen 0.5x-1.5x rate to the audio element directly, so one rendered
    // file per line covers every speed instead of five.
    speech = await synthesize(line.en, { voice, speed: 1 });
  } catch {
    throw new UpstreamError("tts failed");
  }
  await recordUsage("tts", speech.chars, costOf("tts", speech.chars, cfg));
  return speech.audio.toString("base64");
}
