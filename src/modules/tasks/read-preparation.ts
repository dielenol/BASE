import "server-only";

import { rolloverRecurringTasks } from "@/modules/tasks/recurrence";

const ROLLOVER_DEDUPE_WINDOW_MS = 5_000;
const MAX_ROLLOVER_ENTRIES = 100;

type RolloverResult = Awaited<ReturnType<typeof rolloverRecurringTasks>>;
type RolloverEntry = {
  bucket: number;
  promise: Promise<RolloverResult>;
};

const rolloverByUser = new Map<string, RolloverEntry>();

export function ensureRecurringTasksPrepared(
  userId: string,
  now = new Date(),
) {
  const bucket = Math.floor(now.getTime() / ROLLOVER_DEDUPE_WINDOW_MS);
  const existing = rolloverByUser.get(userId);
  if (existing?.bucket === bucket) return existing.promise;

  pruneRolloverEntries(bucket);

  const promise = rolloverRecurringTasks(userId, now).catch((error) => {
    if (rolloverByUser.get(userId)?.promise === promise) {
      rolloverByUser.delete(userId);
    }
    throw error;
  });
  rolloverByUser.set(userId, { bucket, promise });
  return promise;
}

function pruneRolloverEntries(currentBucket: number) {
  for (const [cachedUserId, entry] of rolloverByUser) {
    if (entry.bucket < currentBucket) rolloverByUser.delete(cachedUserId);
  }

  while (rolloverByUser.size >= MAX_ROLLOVER_ENTRIES) {
    const oldestUserId = rolloverByUser.keys().next().value;
    if (oldestUserId === undefined) break;
    rolloverByUser.delete(oldestUserId);
  }
}

export function clearRecurringTaskPreparationCache() {
  rolloverByUser.clear();
}
