/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { startVisiblePolling } from "./visible-polling";

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("visible polling", () => {
  it("backs off both successful and failed reads and stops after two minutes", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const times: number[] = [];
    const start = Date.now();
    const poll = vi.fn(async () => {
      times.push(Date.now() - start);
      if (times.length % 2) throw new Error("offline");
    });
    const onExpire = vi.fn();
    const stop = startVisiblePolling({ poll, onExpire });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(times).toEqual([2_000, 7_000, 17_000, 47_000, 77_000, 107_000]);
    expect(onExpire).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(poll).toHaveBeenCalledTimes(6);
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });

  it("pauses hidden reads, aborts in-flight work, and preserves backoff on wake", async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const poll = vi.fn<(signal: AbortSignal) => Promise<void>>().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(undefined);
    const stop = startVisiblePolling({ poll, onExpire: vi.fn() });
    await vi.advanceTimersByTimeAsync(2_000);
    const signal = poll.mock.calls[0][0];
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(3_999);
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(poll).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(poll).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(poll).toHaveBeenCalledTimes(3);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("counts hidden time toward expiry and never restarts on a later wake", async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const poll = vi.fn(async () => {});
    const onExpire = vi.fn();
    const stop = startVisiblePolling({ poll, onExpire });
    await vi.advanceTimersByTimeAsync(120_000);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(poll).not.toHaveBeenCalled();
    expect(onExpire).toHaveBeenCalledOnce();
    stop();
  });

  it("aborts a stalled read at the deadline and removes all work on cleanup", async () => {
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const poll = vi.fn<(signal: AbortSignal) => Promise<void>>().mockImplementation(() => new Promise(() => {}));
    const onExpire = vi.fn();
    const stop = startVisiblePolling({ poll, onExpire });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(poll).toHaveBeenCalledOnce();
    expect(poll.mock.calls[0][0].aborted).toBe(true);
    expect(onExpire).toHaveBeenCalledOnce();
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});
