import { afterEach, describe, expect, it, vi } from "vitest";
import type { BackgroundBudgetDecision } from "@life-os/notification-core";

import type { WorkerConfig } from "./config.js";
import { ConsumerRegistry, type DueWorkConsumer } from "./consumer.js";
import type { NotificationStore } from "./database.js";
import { WorkerHealthState } from "./health.js";
import type { WorkerLogger } from "./logger.js";
import type { OperationalMonitor } from "./monitoring.js";
import { NotificationScheduler, type SchedulerHooks } from "./scheduler.js";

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
  hooks: SchedulerHooks = {
    budgetGuard: async () => ({ allowed: true, reason: "local", retryAfterMs: 0 }),
  },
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
    registry, health, makeMonitor(), silentLogger, hooks,
  );
  return { scheduler, health, consumer };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("NotificationScheduler", () => {
  it("makes no database calls through 31 days of denied budget checks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const budgetGuard = vi.fn<() => Promise<BackgroundBudgetDecision>>(async () => ({
      allowed: false, reason: "budget_exhausted", retryAfterMs: 3_600_000,
    }));
    const initialize = vi.fn(async () => undefined);
    const { scheduler, consumer, health } = makeScheduler(store, makeConfig("active"), {
      budgetGuard, initialize,
    });
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(31 * 24 * 3_600_000);
    expect(budgetGuard).toHaveBeenCalledTimes(31 * 24 + 1);
    for (const query of Object.values(store)) expect(query).not.toHaveBeenCalled();
    expect(consumer.runDueBatch).not.toHaveBeenCalled();
    expect(initialize).not.toHaveBeenCalled();
    expect(health.readiness()).toMatchObject({
      ready: false, budget: { paused: true, reason: "budget_exhausted" },
    });
    expect(silentLogger.warn).toHaveBeenCalledTimes(1);
    expect(silentLogger.error).not.toHaveBeenCalled();
    await scheduler.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not let wakes bypass a budget pause and resumes after the next allowed check", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const budgetGuard = vi.fn()
      .mockResolvedValueOnce({ allowed: false, reason: "budget_exhausted", retryAfterMs: 3_600_000 })
      .mockResolvedValue({ allowed: true, reason: "within_budget", retryAfterMs: 0 });
    const initialize = vi.fn(async () => undefined);
    const { scheduler, health } = makeScheduler(store, makeConfig("active"), {
      budgetGuard, initialize,
    });
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(3_599_999);
    scheduler.wake();
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(budgetGuard).toHaveBeenCalledTimes(1);
    expect(initialize).not.toHaveBeenCalled();
    for (const query of Object.values(store)) expect(query).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(budgetGuard).toHaveBeenCalledTimes(2);
    expect(initialize).toHaveBeenCalledTimes(1);
    expect(store.recordScan).toHaveBeenCalledTimes(1);
    expect(health.readiness()).toMatchObject({ ready: true, budget: { paused: false } });
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(budgetGuard).toHaveBeenCalledTimes(3);
    expect(store.recordScan).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("fails closed without database writes or sensitive logs if the budget guard throws", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler, health } = makeScheduler(store, makeConfig("active"), {
      budgetGuard: () => { throw new Error("private-api-key"); },
    });
    await scheduler.start();
    for (const query of Object.values(store)) expect(query).not.toHaveBeenCalled();
    expect(health.readiness()).toMatchObject({
      ready: false, budget: { paused: true, reason: "budget_check_failed" },
    });
    expect(JSON.stringify(vi.mocked(silentLogger.warn).mock.calls)).not.toContain("private-api-key");
    expect(silentLogger.error).not.toHaveBeenCalled();
    await scheduler.stop();
  });

  it("preserves a pause longer than Node's maximum timer duration", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const retryAfterMs = 31 * 24 * 3_600_000;
    const budgetGuard = vi.fn<() => Promise<BackgroundBudgetDecision>>(async () => ({
      allowed: false, reason: "budget_exhausted", retryAfterMs,
    }));
    const { scheduler } = makeScheduler(store, makeConfig("active"), { budgetGuard });
    await scheduler.start();
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(retryAfterMs - 1);
    expect(budgetGuard).toHaveBeenCalledOnce();
    for (const query of Object.values(store)) expect(query).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(budgetGuard).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("does not initialize after stop arrives during an outstanding budget check", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    let resolveBudget!: (result: BackgroundBudgetDecision) => void;
    const budgetGuard = vi.fn(() => new Promise<BackgroundBudgetDecision>((resolve) => {
      resolveBudget = resolve;
    }));
    const initialize = vi.fn(async () => undefined);
    const { scheduler } = makeScheduler(store, makeConfig("active"), { budgetGuard, initialize });
    const starting = scheduler.start();
    await vi.advanceTimersByTimeAsync(0);
    const stopping = scheduler.stop();
    resolveBudget({ allowed: true, reason: "within_budget", retryAfterMs: 0 });
    await Promise.all([starting, stopping]);
    expect(initialize).not.toHaveBeenCalled();
    for (const query of Object.values(store)) expect(query).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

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

  it("backs off unclaimable due work while preserving the recovery deadline", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore(1);
    store.getNextDueAt.mockResolvedValue(new Date(Date.now() - 1));
    const { scheduler, consumer, health } = makeScheduler(store);
    await scheduler.start();

    // Empty SKIP LOCKED claims must not turn a past due timestamp into a hot loop.
    expect(health.readiness().nextScanAt).toBe("2026-08-17T00:00:30.000Z");
    for (const delay of [30_000, 60_000, 120_000, 240_000, 150_000]) {
      const attempts = consumer.runDueBatch.mock.calls.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(consumer.runDueBatch).toHaveBeenCalledTimes(attempts);
      await vi.advanceTimersByTimeAsync(1);
      expect(consumer.runDueBatch).toHaveBeenCalledTimes(attempts + 1);
    }
    expect(store.recoverStaleLeases).toHaveBeenCalledTimes(2);
    expect(store.expireOverdueJobs).toHaveBeenCalledTimes(2);
    expect(health.readiness().nextScanAt).toBe("2026-08-17T00:20:00.000Z");
    await scheduler.stop();
  });

  it("resets empty-claim backoff after progress and drains full batches immediately", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore(1);
    store.getNextDueAt.mockResolvedValue(new Date(Date.now() - 1));
    const { scheduler, consumer, health } = makeScheduler(store);
    await scheduler.start();
    await vi.advanceTimersByTimeAsync(30_000);
    consumer.runDueBatch.mockResolvedValueOnce({ claimed: 50, processed: 50, hasMore: true });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(3);
    expect(health.readiness().nextScanAt).toBe("2026-08-17T00:01:30.000Z");
    await vi.advanceTimersByTimeAsync(1);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(4);
    expect(health.readiness().nextScanAt).toBe("2026-08-17T00:02:00.001Z");
    await scheduler.stop();
  });

  it("coalesces outage wakes without bypassing retry deadlines and resets after success", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler, health } = makeScheduler(store);
    await scheduler.start();
    store.getQueueMetrics.mockRejectedValue(new Error("database unavailable"));
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);

    for (const delay of [30_000, 60_000]) {
      const attempts = store.getQueueMetrics.mock.calls.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      scheduler.wake();
      scheduler.wake();
      await vi.advanceTimersByTimeAsync(0);
      expect(store.getQueueMetrics).toHaveBeenCalledTimes(attempts);
      await vi.advanceTimersByTimeAsync(1);
      expect(store.getQueueMetrics).toHaveBeenCalledTimes(attempts + 1);
    }
    store.getQueueMetrics.mockResolvedValue({
      owner: "worker", pending: 0, recoveryNeeded: 0,
      overdue: 0, dead: 0, oldestOverdueAt: null,
    });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(health.readiness().ready).toBe(true);
    const recoveredAttempts = store.getQueueMetrics.mock.calls.length;
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(recoveredAttempts + 1);

    store.getQueueMetrics.mockRejectedValueOnce(new Error("database unavailable again"));
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    const failedAttempts = store.getQueueMetrics.mock.calls.length;
    await vi.advanceTimersByTimeAsync(29_999);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(failedAttempts);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(failedAttempts + 1);
    expect(health.readiness().ready).toBe(true);
    await scheduler.stop();
  });

  it("preserves failure backoff when wakes arrive during the failed cycle", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    let rejectMetrics!: (error: Error) => void;
    store.getQueueMetrics.mockReturnValueOnce(new Promise((_, reject) => {
      rejectMetrics = reject;
    }));
    const { scheduler } = makeScheduler(store);
    const starting = scheduler.start();
    scheduler.wake();
    scheduler.wake();
    rejectMetrics(new Error("database unavailable"));
    await starting;
    await vi.advanceTimersByTimeAsync(29_999);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(2);
    await scheduler.stop();
  });

  it("coalesces in-flight wakes into one follow-up cycle after success", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    const { scheduler, consumer } = makeScheduler(store);
    let resolveBatch!: (result: { claimed: number; processed: number; hasMore: boolean }) => void;
    consumer.runDueBatch.mockReturnValueOnce(new Promise((resolve) => {
      resolveBatch = resolve;
    }));
    const starting = scheduler.start();
    scheduler.wake();
    scheduler.wake();
    // Let startup reconciliation reach the deferred consumer.
    await vi.advanceTimersByTimeAsync(0);
    resolveBatch({ claimed: 0, processed: 0, hasMore: false });
    await starting;
    await vi.advanceTimersByTimeAsync(1);
    expect(consumer.runDueBatch).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
    await scheduler.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits for failed-cycle diagnostics on stop and leaves no retry timer", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
    const store = makeIdleStore();
    store.getQueueMetrics.mockRejectedValueOnce(new Error("database unavailable"));
    let resolveError!: () => void;
    store.recordError.mockReturnValueOnce(new Promise((resolve) => {
      resolveError = resolve;
    }));
    const { scheduler } = makeScheduler(store);
    const starting = scheduler.start();
    await vi.advanceTimersByTimeAsync(0);
    let stopped = false;
    const stopping = scheduler.stop().then(() => { stopped = true; });
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);
    resolveError();
    await Promise.all([starting, stopping]);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(store.getQueueMetrics).toHaveBeenCalledTimes(1);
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
      { budgetGuard: async () => ({ allowed: true, reason: "local", retryAfterMs: 0 }) },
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
      { budgetGuard: async () => ({ allowed: true, reason: "local", retryAfterMs: 0 }) },
    );

    await scheduler.start();
    scheduler.wake();
    await vi.advanceTimersByTimeAsync(0);

    expect(reconcileSchedules).toHaveBeenCalledTimes(1);
    await scheduler.stop();
  });
});
