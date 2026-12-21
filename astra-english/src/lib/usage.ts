import { gte } from "drizzle-orm";
import { getDb } from "@/db";
import { modelUsage } from "@/db/schema";
import { getConfig, type AppConfig } from "@/lib/config";

export type UsageKind = "stt" | "chat_fast" | "chat_smart" | "tts";

const kyivDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Kyiv",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD in Europe/Kyiv. */
export function kyivDate(d: Date): string {
  return kyivDay.format(d);
}

/** YYYY-MM in Europe/Kyiv. */
export function kyivMonth(d: Date): string {
  return kyivDate(d).slice(0, 7);
}

/** Cost in USD for stt (units = minutes) or tts (units = characters). */
export function costOf(kind: "stt" | "tts", units: number, cfg: AppConfig): number {
  if (kind === "stt") return units * cfg.prices.sttPerMin;
  return (units / 1_000_000) * cfg.prices.ttsPerMChar;
}

/** Cost in USD for a chat call by tier and token counts. */
export function chatCost(
  tier: "fast" | "smart",
  tokensIn: number,
  tokensOut: number,
  cfg: AppConfig,
): number {
  const inPrice = tier === "fast" ? cfg.prices.chatFastPerMTokIn : cfg.prices.chatSmartPerMTokIn;
  const outPrice = tier === "fast" ? cfg.prices.chatFastPerMTokOut : cfg.prices.chatSmartPerMTokOut;
  return (tokensIn / 1e6) * inPrice + (tokensOut / 1e6) * outPrice;
}

export async function recordUsage(
  kind: UsageKind,
  units: number,
  costUsd: number,
): Promise<void> {
  const db = await getDb();
  await db.insert(modelUsage).values({ kind, units, costUsd });
}

/** Spend in USD for the Kyiv calendar day or month containing `now`. */
export async function getSpend(period: "day" | "month", now = new Date()): Promise<number> {
  const db = await getDb();
  const horizon = new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ at: modelUsage.at, costUsd: modelUsage.costUsd })
    .from(modelUsage)
    .where(gte(modelUsage.at, horizon));
  const key = period === "day" ? kyivDate(now) : kyivMonth(now);
  return rows
    .filter((r) => (period === "day" ? kyivDate(r.at) : kyivMonth(r.at)) === key)
    .reduce((sum, r) => sum + r.costUsd, 0);
}

export type BudgetStatus = "ok" | "day_blocked" | "month_blocked";

export async function checkBudget(now = new Date()): Promise<BudgetStatus> {
  const cfg = await getConfig();
  const month = await getSpend("month", now);
  if (month >= cfg.caps.monthUsd) return "month_blocked";
  const day = await getSpend("day", now);
  if (day >= cfg.caps.dayUsd) return "day_blocked";
  return "ok";
}
