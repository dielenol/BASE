import { afterEach, describe, expect, it, vi } from "vitest";

const { rolloverRecurringTasks } = vi.hoisted(() => ({
  rolloverRecurringTasks: vi.fn(async () => ({
    series: 0,
    created: 0,
    skipped: 0,
    deleted: 0,
    detached: 0,
  })),
}));

vi.mock("@/modules/tasks/recurrence", () => ({ rolloverRecurringTasks }));

import {
  clearRecurringTaskPreparationCache,
  ensureRecurringTasksPrepared,
} from "@/modules/tasks/read-preparation";

afterEach(() => {
  clearRecurringTaskPreparationCache();
  vi.clearAllMocks();
});

describe("ensureRecurringTasksPrepared", () => {
  it("deduplicates recurring-task preparation within a short request burst", async () => {
    const now = new Date("2026-08-06T01:00:01.000Z");

    await Promise.all([
      ensureRecurringTasksPrepared("user-1", now),
      ensureRecurringTasksPrepared("user-1", new Date(now.getTime() + 2_000)),
    ]);

    expect(rolloverRecurringTasks).toHaveBeenCalledOnce();
  });

  it("runs again after the deduplication window changes", async () => {
    await ensureRecurringTasksPrepared(
      "user-1",
      new Date("2026-08-06T01:00:01.000Z"),
    );
    await ensureRecurringTasksPrepared(
      "user-1",
      new Date("2026-08-06T01:00:06.000Z"),
    );

    expect(rolloverRecurringTasks).toHaveBeenCalledTimes(2);
  });

  it("clears a failed entry so the next request can retry", async () => {
    rolloverRecurringTasks
      .mockRejectedValueOnce(new Error("rollover failed"))
      .mockResolvedValueOnce({
        series: 0,
        created: 0,
        skipped: 0,
        deleted: 0,
        detached: 0,
      });
    const now = new Date("2026-08-06T01:00:01.000Z");

    await expect(ensureRecurringTasksPrepared("user-1", now)).rejects.toThrow(
      "rollover failed",
    );
    await expect(ensureRecurringTasksPrepared("user-1", now)).resolves.toEqual(
      expect.objectContaining({ series: 0 }),
    );

    expect(rolloverRecurringTasks).toHaveBeenCalledTimes(2);
  });

  it("bounds cached users during a same-window burst", async () => {
    const now = new Date("2026-08-06T01:00:01.000Z");

    await Promise.all(
      Array.from({ length: 101 }, (_, index) =>
        ensureRecurringTasksPrepared(`user-${index}`, now),
      ),
    );
    await ensureRecurringTasksPrepared("user-0", now);

    expect(rolloverRecurringTasks).toHaveBeenCalledTimes(102);
  });
});
