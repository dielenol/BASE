import { describe, expect, it, vi } from "vitest";

import { LatestSaveQueue } from "@/lib/latest-save-queue";

describe("LatestSaveQueue", () => {
  it("runs saves sequentially and coalesces queued changes to the latest value", async () => {
    let releaseFirst: (() => void) | undefined;
    const saved: number[] = [];
    const save = vi.fn(async (value: number) => {
      saved.push(value);
      if (value === 1) await new Promise<void>((resolve) => { releaseFirst = resolve; });
    });
    const queue = new LatestSaveQueue(save);

    queue.enqueue(1);
    queue.enqueue(2);
    queue.enqueue(3);
    expect(saved).toEqual([1]);
    releaseFirst?.();
    await queue.waitForIdle();

    expect(saved).toEqual([1, 3]);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("reports an error and becomes idle", async () => {
    const onError = vi.fn();
    const queue = new LatestSaveQueue(async () => { throw new Error("offline"); }, onError);
    queue.enqueue("draft");
    await queue.waitForIdle();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "offline" }));
  });
});
