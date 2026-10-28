import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BackgroundBudgetDecision } from "@life-os/notification-core";
import { loadWorkerConfig, type WorkerConfig } from "./config.js";
import type { NotificationStore } from "./database.js";
import type { WorkerHealthState } from "./health.js";
import type { PushGateway } from "./push.js";

const controls = vi.hoisted(() => ({
  listen: vi.fn(async () => 3002),
  close: vi.fn(async () => undefined),
  createBudgetGuard: vi.fn(),
  health: null as WorkerHealthState | null,
  wakeTarget: null as { wake(): void } | null,
}));

vi.mock("./http-server.js", () => ({
  WorkerHttpServer: class {
    constructor(_config: WorkerConfig, health: WorkerHealthState, wakeTarget: { wake(): void }) {
      controls.health = health;
      controls.wakeTarget = wakeTarget;
    }
    listen = controls.listen;
    close = controls.close;
  },
}));

vi.mock("@life-os/notification-core", async (importOriginal) => ({
  ...await importOriginal<typeof import("@life-os/notification-core")>(),
  createBackgroundBudgetGuard: controls.createBudgetGuard,
}));

import { WorkerRuntime } from "./runtime.js";

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const allowed: BackgroundBudgetDecision = {
  allowed: true, reason: "within_budget", retryAfterMs: 0,
};
const denied: BackgroundBudgetDecision = {
  allowed: false, reason: "budget_exhausted", retryAfterMs: 3_600_000,
};

function config(): WorkerConfig {
  return loadWorkerConfig({
    DATABASE_URL: "postgresql://example.invalid/life_os",
    VAPID_PUBLIC_KEY: "public", VAPID_PRIVATE_KEY: "private",
    LIFE_OS_WORKER_READY_TOKEN: "r".repeat(32),
    LIFE_OS_WORKER_WAKE_SECRET: "w".repeat(32),
    LIFE_OS_NEON_API_KEY: "neon-private-key", LIFE_OS_NEON_PROJECT_ID: "neon-project",
  });
}

function store() {
  return {
    connect: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    initializeHeartbeat: vi.fn(async () => undefined),
    reconcileSchedules: vi.fn(async () => ({
      digestJobs: 0, timeBlockJobs: 0, workReminderJobs: 0, canceledJobs: 0,
    })),
    getQueueMetrics: vi.fn(async () => ({
      owner: "worker", pending: 0, recoveryNeeded: 0,
      overdue: 0, dead: 0, oldestOverdueAt: null,
    })),
    recordScan: vi.fn(async () => undefined),
    recordError: vi.fn(async () => undefined),
  };
}

const runtimes: WorkerRuntime[] = [];

function runtime(database: ReturnType<typeof store>, budgetGuard?: () => Promise<BackgroundBudgetDecision>) {
  const instance = new WorkerRuntime(config(), {
    store: database as unknown as NotificationStore,
    push: {} as PushGateway,
    logger,
    ...(budgetGuard ? { budgetGuard } : {}),
  });
  runtimes.push(instance);
  return instance;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
  controls.createBudgetGuard.mockReturnValue(vi.fn(async () => denied));
});

afterEach(async () => {
  for (const instance of runtimes.splice(0)) await instance.stop();
  vi.useRealTimers();
});

describe("WorkerRuntime budget admission", () => {
  it("starts HTTP while denied and never initializes or queries the database for 31 days", async () => {
    const database = store();
    const instance = runtime(database);
    await instance.start();
    expect(controls.createBudgetGuard).toHaveBeenCalledWith({
      databaseUrl: config().databaseUrl, apiKey: "neon-private-key", projectId: "neon-project",
    });
    expect(controls.listen).toHaveBeenCalledOnce();
    expect(controls.health?.health()).toMatchObject({
      state: "RUNNING", budget: { paused: true, reason: "budget_exhausted" },
    });
    await vi.advanceTimersByTimeAsync(31 * 24 * 3_600_000);
    for (const query of Object.values(database)) expect(query).not.toHaveBeenCalled();
    expect(logger.error).not.toHaveBeenCalled();
    await instance.stop();
    // Pool.end() only releases local resources; it does not establish a connection.
    expect(database.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("initializes once after admission resumes and checks every subsequent wake", async () => {
    const database = store();
    const budgetGuard = vi.fn().mockResolvedValueOnce(denied).mockResolvedValue(allowed);
    await runtime(database, budgetGuard).start();
    controls.wakeTarget?.wake();
    await vi.advanceTimersByTimeAsync(3_599_999);
    expect(budgetGuard).toHaveBeenCalledOnce();
    expect(database.connect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(database.connect).toHaveBeenCalledOnce();
    expect(database.initializeHeartbeat).toHaveBeenCalledOnce();
    expect(database.recordScan).toHaveBeenCalledOnce();
    expect(controls.health?.readiness().ready).toBe(true);
    controls.wakeTarget?.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(budgetGuard).toHaveBeenCalledTimes(3);
    expect(database.connect).toHaveBeenCalledOnce();
    expect(database.initializeHeartbeat).toHaveBeenCalledOnce();
    expect(database.recordScan).toHaveBeenCalledTimes(2);
    budgetGuard.mockResolvedValue(denied);
    controls.wakeTarget?.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(database.recordScan).toHaveBeenCalledTimes(2);
    expect(controls.health?.readiness().ready).toBe(false);
  });

  it("keeps startup database failures alive and retries admission after failure backoff", async () => {
    const database = store();
    database.connect.mockRejectedValueOnce(new Error("database unavailable"));
    const budgetGuard = vi.fn(async () => allowed);
    await runtime(database, budgetGuard).start();
    expect(controls.health?.health().state).toBe("RUNNING");
    expect(database.connect).toHaveBeenCalledOnce();
    expect(database.initializeHeartbeat).not.toHaveBeenCalled();
    expect(database.recordError).toHaveBeenCalledOnce();
    controls.wakeTarget?.wake();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(budgetGuard).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(budgetGuard).toHaveBeenCalledTimes(2);
    expect(database.connect).toHaveBeenCalledTimes(2);
    expect(database.initializeHeartbeat).toHaveBeenCalledOnce();
    expect(controls.health?.readiness().ready).toBe(true);
  });
});
