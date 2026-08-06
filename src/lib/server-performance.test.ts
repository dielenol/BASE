import { afterEach, describe, expect, it, vi } from "vitest";

import { measureServerOperation } from "@/lib/server-performance";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("measureServerOperation", () => {
  it("writes a completed operation before returning the result", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL_REGION", "sin1");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);

    await expect(measureServerOperation("today.tasks", async () => "done"))
      .resolves.toBe("done");

    expect(readEvent(info)).toMatchObject({
      level: "info",
      message: "server_operation",
      operation: "today.tasks",
      status: "ok",
      region: "sin1",
    });
  });

  it("records failed operations and preserves the original error", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const failure = new Error("query failed");

    await expect(measureServerOperation("today.tasks", async () => {
      throw failure;
    })).rejects.toBe(failure);

    expect(readEvent(info)).toMatchObject({
      operation: "today.tasks",
      status: "error",
      region: "local",
    });
  });
});

function readEvent(info: ReturnType<typeof vi.spyOn>) {
  expect(info).toHaveBeenCalledOnce();
  const event = JSON.parse(String(info.mock.calls[0]?.[0])) as Record<string, unknown>;
  expect(event.durationMs).toEqual(expect.any(Number));
  return event;
}
