import "server-only";

import { createBackgroundBudgetGuard } from "@life-os/notification-core";
import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";

let guard: ReturnType<typeof createBackgroundBudgetGuard> | undefined;

// Control-plane requests do not wake Postgres. Keep this away from direct reads
// and writes: only automatic work/new AI jobs may spend the background allowance.
export function getBackgroundBudget() {
  if (!guard) {
    const env = getServerEnv();
    guard = createBackgroundBudgetGuard({
      databaseUrl: env.DATABASE_URL,
      apiKey: env.LIFE_OS_NEON_API_KEY,
      projectId: env.LIFE_OS_NEON_PROJECT_ID,
    });
  }
  return guard();
}

export async function requireBackgroundBudget() {
  const decision = await getBackgroundBudget();
  if (!decision.allowed) {
    throw new PublicHttpError(503, "BACKGROUND_BUDGET_PAUSED",
      "월간 사용량을 보호하기 위해 자동 작업을 쉬고 있습니다. 직접 사용하는 기능은 계속 이용할 수 있습니다.",
      { reason: decision.reason, usedCuHours: decision.usedCuHours, limitCuHours: decision.limitCuHours },
      Math.ceil(decision.retryAfterMs / 1_000));
  }
}
