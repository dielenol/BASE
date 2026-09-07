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

  it("retains a failed value and retries it explicitly", async () => {
    let offline = true;
    const onError = vi.fn();
    const save = vi.fn(async () => {
      if (offline) throw new Error("offline");
    });
    const queue = new LatestSaveQueue(save, onError);

    queue.enqueue("draft");
    await queue.waitForIdle();

    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "offline" }));

    offline = false;
    queue.retry();
    await queue.waitForIdle();

    expect(save).toHaveBeenCalledTimes(2);
  });

  it("keeps the newest value queued while paused after an error", async () => {
    let rejectFirst: ((error: Error) => void) | undefined;
    const attempted: number[] = [];
    const queue = new LatestSaveQueue<number>(async (value) => {
      attempted.push(value);
      if (value === 1) {
        await new Promise<void>((_resolve, reject) => {
          rejectFirst = reject;
        });
      }
    });

    queue.enqueue(1);
    queue.enqueue(2);
    rejectFirst?.(new Error("offline"));
    await queue.waitForIdle();
    queue.enqueue(3);

    expect(attempted).toEqual([1]);

    queue.retry();
    await queue.waitForIdle();

    expect(attempted).toEqual([1, 3]);
  });

  it("can discard a failed pending value without retrying it", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("offline"));
    const queue = new LatestSaveQueue(save);

    queue.enqueue("discard me");
    await queue.waitForIdle();
    queue.clear();
    queue.retry();
    await queue.waitForIdle();

    expect(save).toHaveBeenCalledTimes(1);
  });

  it("flushes an explicit latest value before resolving", async () => {
    const saved: string[] = [];
    const queue = new LatestSaveQueue<string>(async (value) => {
      await Promise.resolve();
      saved.push(value);
    });

    await queue.flush("blur value");

    expect(saved).toEqual(["blur value"]);
  });

  it("does not restore a discarded save when its in-flight request fails", async () => {
    let rejectSave!: (error: Error) => void;
    const save = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectSave = reject; }));
    const onError = vi.fn();
    const queue = new LatestSaveQueue(save, onError);

    queue.enqueue("discarded");
    queue.clear();
    rejectSave(new Error("late network failure"));
    await queue.waitForIdle();
    queue.retry();
    await queue.waitForIdle();

    expect(save).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("continues newer work after clearing a save whose request later fails", async () => {
    let rejectSave!: (error: Error) => void;
    const save = vi.fn<(value: string) => Promise<void>>()
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { rejectSave = reject; }))
      .mockResolvedValue(undefined);
    const onError = vi.fn();
    const queue = new LatestSaveQueue(save, onError);

    queue.enqueue("discarded");
    queue.enqueue("also discarded");
    queue.clear();
    queue.enqueue("new draft");
    rejectSave(new Error("late network failure"));
    await queue.waitForIdle();

    expect(save.mock.calls).toEqual([["discarded"], ["new draft"]]);
    expect(onError).not.toHaveBeenCalled();
  });
});
