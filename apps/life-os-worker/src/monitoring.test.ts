import { afterEach, describe, expect, it, vi } from "vitest";

import type { QueueMetrics } from "./database.js";
import type { WorkerLogger } from "./logger.js";
import { OperationalMonitor } from "./monitoring.js";

const LOGGER: WorkerLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

function metrics(dead: number): QueueMetrics {
  return {
    owner: "worker",
    pending: 0,
    recoveryNeeded: 0,
    overdue: 0,
    dead,
    oldestOverdueAt: null,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("OperationalMonitor dead job alerts", () => {
  it("does not repeat an alert for an unchanged cumulative dead count", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const monitor = new OperationalMonitor(
      null,
      "https://discord.example.invalid/webhook",
      () => true,
      LOGGER,
    );
    const firstSeenAt = new Date("2036-01-01T00:00:00.000Z");

    await monitor.observeQueue(metrics(2), firstSeenAt);
    await monitor.observeQueue(metrics(2), new Date(firstSeenAt.getTime() + 16 * 60_000));

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("updates the baseline on decreases and alerts when the count increases again", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const monitor = new OperationalMonitor(
      null,
      "https://discord.example.invalid/webhook",
      () => true,
      LOGGER,
    );
    const firstSeenAt = new Date("2036-01-01T00:00:00.000Z");

    await monitor.observeQueue(metrics(2), firstSeenAt);
    await monitor.observeQueue(metrics(1), new Date(firstSeenAt.getTime() + 5 * 60_000));
    await monitor.observeQueue(metrics(2), new Date(firstSeenAt.getTime() + 16 * 60_000));

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
