import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { settings } from "@/db/schema";

export type AppConfig = {
  models: { stt: string; chatFast: string; chatSmart: string; tts: string };
  prices: {
    sttPerMin: number;
    chatFastPerMTokIn: number;
    chatFastPerMTokOut: number;
    chatSmartPerMTokIn: number;
    chatSmartPerMTokOut: number;
    ttsPerMChar: number;
  };
  caps: { dayUsd: number; monthUsd: number };
  voice: { name: string; speed: number };
  dailyMinutes: number;
};

// Model names and prices checked against the OpenAI pricing docs on 2026-11-26:
// gpt-4o-mini-transcribe $0.003/min; gpt-5-mini $0.25/$2.00 per 1M tokens;
// gpt-5.1 $1.25/$10.00 per 1M tokens; gpt-4o-mini-tts ~ $0.015/min of audio,
// approximated here as $17 per 1M input characters for budgeting.
export const DEFAULT_CONFIG: AppConfig = {
  models: {
    stt: "gpt-4o-mini-transcribe",
    chatFast: "gpt-5-mini",
    chatSmart: "gpt-5.1",
    tts: "gpt-4o-mini-tts",
  },
  prices: {
    sttPerMin: 0.003,
    chatFastPerMTokIn: 0.25,
    chatFastPerMTokOut: 2.0,
    chatSmartPerMTokIn: 1.25,
    chatSmartPerMTokOut: 10.0,
    ttsPerMChar: 17.0,
  },
  caps: { dayUsd: 1.0, monthUsd: 25.0 },
  voice: { name: "marin", speed: 1 },
  dailyMinutes: 90,
};

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as (keyof AppConfig)[];

export async function getConfig(): Promise<AppConfig> {
  const db = await getDb();
  const rows = await db.select().from(settings);
  const cfg = structuredClone(DEFAULT_CONFIG) as AppConfig;
  for (const row of rows) {
    if ((CONFIG_KEYS as string[]).includes(row.key)) {
      // Stored value replaces the default for that key wholesale.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (cfg as any)[row.key] = row.value;
    }
  }
  return cfg;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function getSetting<T>(key: string): Promise<T | null> {
  const db = await getDb();
  const rows = await db.select().from(settings).where(eq(settings.key, key));
  return rows.length ? (rows[0].value as T) : null;
}
