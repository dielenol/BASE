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
    idleScanIntervalMs: 3_600_000,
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

function makeIdleStore(
  pending = 0,
  recoveryNeeded = 0,
  owner: "worker" | "legacy" | "paused" = "worker",
) {
  return {
    reconcileSchedules: vi.fn(async () => ({
      digestJobs: 0, timeBlockJobs: 0, workReminderJobs: 0, canceledJobs: 0,
    })),
    recoverStaleLeases: vi.fn(async () => 0),
    expireOverdueJobs: vi.fn(async () => 0),
    cleanupHistory: vi.fn(async () => ({ jobs: 0, heartbeats: 0 })),
    getQueueMetrics: vi.fn(async () => ({
      owner, pending, recoveryNeeded,
      overdue: 0, dead: 0, oldestOverdueAt: null,
    })),
    getNextDueAt: vi.fn<() => Promise<Date | null>>(async () => null),
    recordScan: vi.fn(async () => undefined),
    recordError: vi.fn(async () => undefined),
  };
}

function makeScheduler(
  store: ReturnType<typeof makeIdleStore>,
  config: WorkerConfig = makeConfig("active"),
) {
  const health = new WorkerHealthState(config.mode, "revision", 720_000);
  health.setComponent("push", true);
  health.setProcessState("RUNNING");
  const consumer = {
    name: "notifications",
    runDueBatch: vi.fn(async () => ({ claimed: 0, processed: 0, hasMore: false })),
  };
  const registry = new ConsumerRegistry();
  registry.register(consumer);
  const scheduler = new NotificationScheduler(
    config, store as unknown as NotificationStore,
    registry, health, makeMonitor(), silentLogger,
  );
  return { scheduler, health, consumer };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("NotificationScheduler", () => {
  it.each([
    { mode: "shadow", owner: "worker" },
    { mode: "active", owner: "legacy" },
  ] as const)("allows future-only queues to idle in $mode mode with $owner owner", async ({ mode, owner }) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore(1, 0, owner);
    const { scheduler } = makeScheduler(store, makeConfig(mode));
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(3_599_999);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(1);
    expect(store.getNextDueAt).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(2);
    expect(store.reconcileSchedules).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it.each([
    { mode: "shadow", owner: "worker" },
    { mode: "active", owner: "legacy" },
  ] as const)("keeps pending recovery bounded in $mode mode with $owner owner", async ({ mode, owner }) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore(1, 1, owner);
    const { scheduler } = makeScheduler(store, makeConfig(mode));
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(store.reconcileSchedules).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("honors a ten-minute idle interval override", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler } = makeScheduler(store, {
      ...makeConfig("active"), idleScanIntervalMs: 600_000,
    });
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(599_999);
    expect(store.reconcileSchedules).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.reconcileSchedules).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("does not query the database during an hour of expected empty-queue sleep", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler, health, consumer } = makeScheduler(store);
    await scheduler.start();

    await vi.advanceTimersByTimeAsync(3_599_999);
    for (const [name, query] of Object.entries(store)) {
      expect(query).toHaveBeenCalledTimes(name === "recordError" ? 0 : 1);
    }
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(1);
    expect(health.readiness().ready).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(store.reconcileSchedules).toHaveBeenCalledTimes(2);
    expect(store.recordScan).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("keeps ten-minute recovery for outstanding jobs even without a due timer", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    // Queue metrics count processing leases and unfinished partial jobs too.
    const store = makeIdleStore(1, 1);
    const { scheduler } = makeScheduler(store);
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(599_999);
    expect(store.recoverStaleLeases).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.recoverStaleLeases).toHaveBeenCalledTimes(2);
    expect(store.expireOverdueJobs).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("lets future scheduled jobs sleep past ten minutes and still runs at their due time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore(1);
    store.getNextDueAt.mockResolvedValueOnce(new Date(Date.now() + 30 * 60_000));
    const { scheduler, consumer } = makeScheduler(store);
    await scheduler.start();
    expect(store.recordScan).toHaveBeenCalledWith(
      "test-worker", new Date("2026-08-17T00:00:00.000Z"),
      new Date("2026-08-17T00:30:00.000Z"),
    );
    await vi.advanceTimersByTimeAsync(30 * 60_000 - 1);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("keeps recovery bounded when a processing lease or retry coexists with future work", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore(2, 1);
    store.getNextDueAt.mockResolvedValue(new Date(Date.now() + 30 * 60_000));
    const { scheduler } = makeScheduler(store);
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(store.recoverStaleLeases).toHaveBeenCalledTimes(2);
    expect(store.expireOverdueJobs).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("interrupts idle sleep on wake and runs newly scheduled work at its exact due time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler, consumer } = makeScheduler(store);
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    store.getQueueMetrics.mockResolvedValue({
      owner: "worker", pending: 1, recoveryNeeded: 0,
      overdue: 0, dead: 0, oldestOverdueAt: null,
    });
    const dueAt = new Date(Date.now() + 45_000);
    store.getNextDueAt.mockResolvedValue(dueAt);
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(1);
    expect(consumer.runDueBatch.mock.calls.length).toBeGreaterThanOrEqual(2);
    const beforeDue = consumer.runDueBatch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(44_998);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(beforeDue);
    store.getNextDueAt.mockResolvedValue(null);
    await vi.advanceTimersByTimeAsync(1);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(beforeDue + 1);
    await scheduler.stop();
  });

  it("retries a failed idle wake after thirty seconds and restores readiness", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler, health } = makeScheduler(store);
    await scheduler.start();
    store.getQueueMetrics.mockRejectedValueOnce(new Error("database unavailable"));
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(health.readiness().ready).toBe(false);
    expect(store.recordError).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(3);
    expect(store.reconcileSchedules).toHaveBeenCalledTimes(2);
    expect(health.readiness().ready).toBe(true);
    await scheduler.stop();
  });

  it("caps repeated failure retries at the active recovery interval", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler } = makeScheduler(store);
    await scheduler.start();
    store.getQueueMetrics.mockRejectedValue(new Error("database unavailable"));
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    for (const delay of [30_000, 60_000, 120_000, 240_000, 480_000, 600_000]) {
      const attempts = store.getQueueMetrics.mock.calls.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(store.getQueueMetrics).toHaveBeenCalledTimes(attempts);
      await vi.advanceTimersByTimeAsync(1);
      expect(store.getQueueMetrics).toHaveBeenCalledTimes(attempts + 1);
    }
    await scheduler.stop();
  });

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
