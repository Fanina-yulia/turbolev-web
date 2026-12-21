import OpenAI, { toFile } from "openai";
import { getConfig } from "@/lib/config";

let client: OpenAI | null = null;

export function setOpenAIClientForTests(fake: OpenAI): void {
  client = fake;
}

function getClient(): OpenAI {
  if (!client) {
    client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }
  return client;
}

/** Duration of a 16-bit PCM WAV buffer in seconds; rough byte-based estimate otherwise. */
export function audioSeconds(audio: Buffer, mime: string): number {
  if (mime.includes("wav") && audio.length > 44 && audio.toString("ascii", 0, 4) === "RIFF") {
    const byteRate = audio.readUInt32LE(28);
    if (byteRate > 0) return (audio.length - 44) / byteRate;
  }
  // Compressed voice audio (webm/opus, mp4/aac) is roughly 2 KB/s at speech bitrates.
  return audio.length / 2000;
}

export async function transcribe(
  audio: Buffer,
  mime: string,
): Promise<{ text: string; seconds: number }> {
  const cfg = await getConfig();
  const ext = mime.includes("wav") ? "wav" : mime.includes("mp4") ? "m4a" : "webm";
  const file = await toFile(audio, `speech.${ext}`, { type: mime });
  // No forced language: the student may switch to Ukrainian (підтримка українською),
  // and the model detects the spoken language reliably on its own.
  const res = await getClient().audio.transcriptions.create({
    model: cfg.models.stt,
    file,
  });
  return { text: res.text ?? "", seconds: audioSeconds(audio, mime) };
}

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export async function chat(opts: {
  tier: "fast" | "smart";
  messages: ChatMessage[];
  json?: boolean;
}): Promise<{ text: string; tokensIn: number; tokensOut: number }> {
  const cfg = await getConfig();
  const model = opts.tier === "fast" ? cfg.models.chatFast : cfg.models.chatSmart;
  // Conversation turns must feel instant: on gpt-5-family models ask for minimal
  // reasoning effort for the fast tier (reports on the smart tier keep the default).
  const minimalReasoning = opts.tier === "fast" && model.startsWith("gpt-5");
  const res = await getClient().chat.completions.create({
    model,
    messages: opts.messages,
    ...(opts.json ? { response_format: { type: "json_object" as const } } : {}),
    ...(minimalReasoning ? { reasoning_effort: "minimal" as const } : {}),
  });
  return {
    text: res.choices[0]?.message?.content ?? "",
    tokensIn: res.usage?.prompt_tokens ?? 0,
    tokensOut: res.usage?.completion_tokens ?? 0,
  };
}

export async function synthesize(
  text: string,
  opts: { voice: string; speed: number },
): Promise<{ audio: Buffer; chars: number }> {
  const cfg = await getConfig();
  const res = await getClient().audio.speech.create({
    model: cfg.models.tts,
    voice: opts.voice,
    input: text,
    speed: opts.speed,
    response_format: "mp3",
  });
  const audio = Buffer.from(await res.arrayBuffer());
  return { audio, chars: text.length };
}
