import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createWorkerWakeSignature,
  scheduleWorkerWake,
} from "@/modules/notifications/wake";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("notification worker wake", () => {
  it("signs the exact timestamp and fixed raw body contract", () => {
    expect(createWorkerWakeSignature("secret", "1700000000000")).toBe(
      "4bryYSr2b4WjiRCua_ziBJZfclxc45Y0E-htphs4EJ4",
    );
  });

  it("is a no-op when the worker connection is not configured", async () => {
    vi.stubEnv("LIFE_OS_WORKER_URL", "");
    vi.stubEnv("LIFE_OS_WORKER_WAKE_SECRET", "");
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(scheduleWorkerWake()).resolves.toEqual({ status: "disabled" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports an incomplete or weak worker wake configuration without sending", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    vi.stubEnv("LIFE_OS_WORKER_URL", "https://worker.example.invalid");
    vi.stubEnv("LIFE_OS_WORKER_WAKE_SECRET", "");
    await expect(scheduleWorkerWake()).resolves.toMatchObject({
      status: "failed",
      code: "INCOMPLETE_WORKER_WAKE_CONFIG",
    });

    vi.stubEnv("LIFE_OS_WORKER_WAKE_SECRET", "too-short");
    await expect(scheduleWorkerWake()).resolves.toMatchObject({
      status: "failed",
      code: "INVALID_WORKER_WAKE_SECRET",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a plaintext worker origin in production", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LIFE_OS_WORKER_URL", "http://worker.example.invalid");
    vi.stubEnv("LIFE_OS_WORKER_WAKE_SECRET", "w".repeat(32));
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    await expect(scheduleWorkerWake()).resolves.toEqual({
      status: "failed",
      code: "INSECURE_WORKER_URL",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
