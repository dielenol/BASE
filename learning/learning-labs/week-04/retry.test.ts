import { afterEach, describe, expect, it, vi } from "vitest";
import { RetryableError, runWithRetry } from "./retry";

afterEach(() => vi.useRealTimers());

describe("runWithRetry", () => {
  it("첫 성공을 바로 반환하고 대기하지 않는다", async () => {
    const task = vi.fn().mockResolvedValue("saved");
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(runWithRetry(task, { attempts: 3, sleep })).resolves.toBe(
      "saved",
    );
    expect(task).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("재시도 가능한 두 실패 뒤 성공하며 fake timer로 대기를 검증한다", async () => {
    vi.useFakeTimers();
    const task = vi
      .fn()
      .mockRejectedValueOnce(new RetryableError("timeout"))
      .mockRejectedValueOnce(new RetryableError("timeout"))
      .mockResolvedValue("saved");
    const sleep = vi.fn(
      (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    );
    const result = runWithRetry(task, { attempts: 3, sleep, delayMs: 100 });
    await vi.runAllTimersAsync();
    await expect(result).resolves.toBe("saved");
    expect(task).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenLastCalledWith(100);
  });

  it("재시도 불가 오류는 한 번만 호출하고 전달한다", async () => {
    const error = new Error("invalid input");
    const task = vi.fn().mockRejectedValue(error);
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(runWithRetry(task, { attempts: 3, sleep })).rejects.toBe(
      error,
    );
    expect(task).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("상한 뒤 마지막 재시도 오류를 전달한다", async () => {
    const error = new RetryableError("still down");
    const task = vi.fn().mockRejectedValue(error);
    const sleep = vi.fn().mockResolvedValue(undefined);
    await expect(runWithRetry(task, { attempts: 2, sleep })).rejects.toBe(
      error,
    );
    expect(task).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });
});

it("0회 정책은 즉시 거부하고 task를 호출하지 않는다", async () => {
  const task = vi.fn().mockResolvedValue("saved");
  await expect(
    runWithRetry(task, { attempts: 0, sleep: vi.fn() }),
  ).rejects.toThrow("attempts는 1 이상의 정수");
  expect(task).not.toHaveBeenCalled();
});
