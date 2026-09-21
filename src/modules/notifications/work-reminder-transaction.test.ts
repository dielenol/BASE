import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), wake: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({ transaction: mocks.transaction }), getPool: vi.fn() }));
vi.mock("@/modules/notifications/wake", () => ({ scheduleWorkerWake: mocks.wake }));

import { withWorkReminderTransaction } from "@/modules/notifications/repository";

function queryRows(rows: unknown[]) {
  const query = {
    from: () => query, innerJoin: () => query, where: () => query, limit: async () => rows,
    then: (resolve: (value: unknown[]) => unknown) => Promise.resolve(rows).then(resolve),
  };
  return query;
}

beforeEach(() => vi.resetAllMocks());

describe("work reminder transaction wake boundary", () => {
  it("makes no notification query or wake for empty source IDs", async () => {
    const select = vi.fn();
    mocks.transaction.mockImplementation(async (work) => work({ select }));
    expect(await withWorkReminderTransaction("owner", async (_tx, sync) => {
      await sync("task_due", []);
      return "unchanged";
    })).toBe("unchanged");
    expect(select).not.toHaveBeenCalled();
    expect(mocks.wake).not.toHaveBeenCalled();
  });

  it.each([false, true])("wakes after a successful commit and never on rollback (rollback=%s)", async (rollback) => {
    let committed = false;
    const tx = {
      select: vi.fn()
        .mockReturnValueOnce(queryRows([{ localTime: "09:00", timeZone: "UTC" }]))
        .mockReturnValueOnce(queryRows([{ id: "subscription" }]))
        .mockReturnValueOnce(queryRows([{ id: "task-one", dueOn: "2035-01-01" }])),
      insert: () => ({ values: () => ({ onConflictDoUpdate: () => ({ returning: async () => [{ id: "job" }] }) }) }),
      update: () => ({ set: () => ({ where: () => ({ returning: async () => [] }) }) }),
    };
    mocks.transaction.mockImplementation(async (work) => {
      const result = await work(tx);
      if (rollback) throw new Error("commit failed");
      committed = true;
      return result;
    });
    mocks.wake.mockImplementation(async () => {
      expect(committed).toBe(true);
      throw new Error("worker unreachable");
    });
    const mutation = withWorkReminderTransaction("owner", async (_tx, sync) => {
      await sync("task_due", ["task-one"], new Date("2035-01-01T08:00:00Z"));
      return "saved";
    });
    if (rollback) {
      await expect(mutation).rejects.toThrow("commit failed");
      expect(mocks.wake).not.toHaveBeenCalled();
    } else {
      await expect(mutation).resolves.toBe("saved");
      expect(mocks.wake).toHaveBeenCalledTimes(1);
    }
  });
});
