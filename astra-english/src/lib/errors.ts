import type { BudgetStatus } from "@/lib/usage";

/** Thrown when an upstream AI provider (OpenAI) call fails; callers map this to a 502. */
export class UpstreamError extends Error {}

/** Thrown when the daily/monthly spend cap is already reached; callers map this to a 429. */
export class BudgetBlockedError extends Error {
  readonly status: BudgetStatus;

  constructor(status: Exclude<BudgetStatus, "ok">) {
    super(status);
    this.status = status;
  }
}
