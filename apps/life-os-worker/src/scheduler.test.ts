import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkerConfig } from "./config.js";
import { ConsumerRegistry, type DueWorkConsumer } from "./consumer.js";
import type { NotificationStore } from "./database.js";
import { WorkerHealthState } from "./health.js";
import type { WorkerLogger } from "./logger.js";
import type { OperationalMonitor } from "./monitoring.js";
import { NotificationScheduler } from "./scheduler.js";

const silentLogger: WorkerLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

function makeConfig(mode: "shadow" | "active"): WorkerConfig {
  return {
    mode,
    host: "127.0.0.1",
    port: 3002,
    instanceId: "test-worker",
    databaseUrl: "postgresql://example.invalid/life_os",
    databasePoolMax: 2,
    databaseIdleTimeoutMs: 20_000,
    databaseConnectionTimeoutMs: 10_000,
    vapid: { subject: "mailto:test@example.com", publicKey: "public", privateKey: "private" },
    readyToken: "r".repeat(32),
    wakeSecret: "w".repeat(32),
    wakeReplayWindowMs: 300_000,
    wakeBodyLimitBytes: 1_024,
    wakeRateLimitPerMinute: 60,
    recoveryIntervalMs: 600_000,
    leaseMs: 120_000,
    batchSize: 50,
    jobConcurrency: 5,
    pushConcurrency: 5,
    pushTimeoutMs: 10_000,
    maxDeliveryAttempts: 8,
    healthchecksPingUrl: null,
    discordWebhookUrl: null,
  };
}

function makeMonitor(): OperationalMonitor {
  return {
    observeQueue: vi.fn(async () => undefined),
    reportRuntimeError: vi.fn(async () => undefined),
  } as unknown as OperationalMonitor;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("NotificationScheduler", () => {
  it("runs exact due timers without repeating the full recovery scan", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const reconcileSchedules = vi.fn(async () => ({
      digestJobs: 1,
      timeBlockJobs: 1,
      canceledJobs: 0,
    }));
    const nextDue = new Date("2026-08-17T00:01:00.000Z");
    const store = {
      reconcileSchedules,
      recoverStaleLeases: async () => 0,
      expireOverdueJobs: async () => 0,
      cleanupHistory: async () => ({ jobs: 0, heartbeats: 0 }),
      getQueueMetrics: async () => ({
        owner: "worker",
        pending: 1,
        overdue: 0,
        dead: 0,
        oldestOverdueAt: null,
      }),
      recordScan: async () => undefined,
      recordError: async () => undefined,
      getNextDueAt: async () => nextDue,
    } as unknown as NotificationStore;
    const consumer: DueWorkConsumer = {
      name: "notifications",
      runDueBatch: vi.fn(async () => ({ claimed: 0, processed: 0, hasMore: false })),
    };
    const registry = new ConsumerRegistry();
    registry.register(consumer);
    const health = new WorkerHealthState("active", "revision", 720_000);
    const scheduler = new NotificationScheduler(
      makeConfig("active"),
      store,
      registry,
      health,
      makeMonitor(),
      silentLogger,
    );

    await scheduler.start();
    expect(reconcileSchedules).toHaveBeenCalledTimes(1);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(2);
    expect(reconcileSchedules).toHaveBeenCalledTimes(1);
    await scheduler.stop();
  });

  it("wakes due processing without repeating the full recovery scan", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const reconcileSchedules = vi.fn(async () => ({
      digestJobs: 0,
      timeBlockJobs: 0,
      canceledJobs: 0,
    }));
    const store = {
      reconcileSchedules,
      getQueueMetrics: async () => ({
        owner: "legacy",
        pending: 0,
        overdue: 0,
        dead: 0,
        oldestOverdueAt: null,
      }),
      recordScan: async () => undefined,
      recordError: async () => undefined,
    } as unknown as NotificationStore;
    const scheduler = new NotificationScheduler(
      makeConfig("shadow"),
      store,
      new ConsumerRegistry(),
      new WorkerHealthState("shadow", "revision", 720_000),
      makeMonitor(),
      silentLogger,
    );

    await scheduler.start();
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);

    expect(reconcileSchedules).toHaveBeenCalledTimes(1);
    await scheduler.stop();
  });
});
