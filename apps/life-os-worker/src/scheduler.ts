import type { WorkerConfig } from "./config.js";
import type { ConsumerRegistry } from "./consumer.js";
import type { NotificationStore } from "./database.js";
import type { WorkerHealthState } from "./health.js";
import type { WorkerLogger } from "./logger.js";
import type { OperationalMonitor } from "./monitoring.js";

const FAILURE_RETRY_BASE_MS = 30_000;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1_000;

export class NotificationScheduler {
  #running = false;
  #inFlight: Promise<number> | null = null;
  #timer: NodeJS.Timeout | null = null;
  #rerun = false;
  #forceRecovery = true;
  #lastRecoveryAt: number | null = null;
  #lastCleanupAt: number | null = null;
  #consecutiveFailures = 0;
  #recoveryIntervalMs: number;

  constructor(
    private readonly config: WorkerConfig,
    private readonly store: NotificationStore,
    private readonly consumers: ConsumerRegistry,
    private readonly health: WorkerHealthState,
    private readonly monitor: OperationalMonitor,
    private readonly logger: WorkerLogger,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.#recoveryIntervalMs = config.recoveryIntervalMs;
  }

  async start(): Promise<void> {
    if (this.#running) return;
    this.#running = true;
    this.#forceRecovery = true;
    await this.#tick();
  }

  wake(): void {
    if (!this.#running) return;
    this.#rerun = true;
    this.#clearTimer();
    if (!this.#inFlight) {
      this.#rerun = false;
      this.#schedule(0);
    }
  }

  async stop(): Promise<void> {
    this.#running = false;
    this.#clearTimer();
    await this.#inFlight;
  }

  async #tick(): Promise<void> {
    if (!this.#running || this.#inFlight) {
      this.#rerun = true;
      return;
    }
    const run = this.#runCycle();
    this.#inFlight = run;
    let delay = this.config.recoveryIntervalMs;
    try {
      delay = await run;
      this.#consecutiveFailures = 0;
    } catch (error) {
      this.#consecutiveFailures += 1;
      this.#forceRecovery = true;
      this.health.setComponent("database", false);
      this.health.setComponent("scheduler", false);
      const now = this.clock();
      const errorCode = getErrorCode(error);
      await this.store.recordError(this.config.instanceId, errorCode, now).catch(() => undefined);
      void this.monitor.reportRuntimeError(errorCode, now);
      this.logger.error("scheduler_cycle_failed", error, {
        consecutiveFailures: this.#consecutiveFailures,
      });
      delay = Math.min(
        FAILURE_RETRY_BASE_MS * 2 ** Math.min(this.#consecutiveFailures - 1, 5),
        this.config.recoveryIntervalMs,
      );
    } finally {
      this.#inFlight = null;
    }

    if (!this.#running) return;
    if (this.#rerun) {
      this.#rerun = false;
      this.#schedule(0);
    } else {
      this.#schedule(delay);
    }
  }

  async #runCycle(): Promise<number> {
    const now = this.clock();
    const recoveryDue = this.#forceRecovery
      || this.#lastRecoveryAt === null
      || now.getTime() - this.#lastRecoveryAt >= this.#recoveryIntervalMs;
    let reconciliation = { digestJobs: 0, timeBlockJobs: 0, workReminderJobs: 0, canceledJobs: 0 };
    let recoveredLeases = 0;
    let expiredJobs = 0;
    if (recoveryDue) {
      reconciliation = await this.store.reconcileSchedules(now);
      if (this.config.mode === "active") {
        recoveredLeases = await this.store.recoverStaleLeases(now);
        expiredJobs = await this.store.expireOverdueJobs(now);
        if (
          this.#lastCleanupAt === null
          || now.getTime() - this.#lastCleanupAt >= CLEANUP_INTERVAL_MS
        ) {
          const cleanup = await this.store.cleanupHistory(now);
          this.#lastCleanupAt = now.getTime();
          if (cleanup.jobs > 0 || cleanup.heartbeats > 0) {
            this.logger.info("notification_history_cleaned", cleanup);
          }
        }
      }
      this.#lastRecoveryAt = now.getTime();
      this.#forceRecovery = false;
    }

    const consumerResult = this.config.mode === "active"
      ? await this.consumers.runDue(now)
      : { claimed: 0, processed: 0, hasMore: false };
    const metrics = await this.store.getQueueMetrics(this.clock());
    const completedAt = this.clock();
    const nextDueAt = this.config.mode === "active" && metrics.owner === "worker"
      && !consumerResult.hasMore
      ? await this.store.getNextDueAt(completedAt)
      : null;
    // Future schedules can sleep until their exact due timer. Processing leases,
    // expired jobs and delivery retries retain the bounded recovery scan.
    const canIdle = metrics.pending === 0 || (
      metrics.recoveryNeeded === 0 && metrics.overdue === 0
      && (this.config.mode === "shadow" || metrics.owner !== "worker"
        || (nextDueAt !== null && nextDueAt.getTime() > completedAt.getTime()))
    );
    this.#recoveryIntervalMs = canIdle
      ? this.config.idleScanIntervalMs
      : this.config.recoveryIntervalMs;
    const nextRecoveryAt = (this.#lastRecoveryAt ?? completedAt.getTime())
      + this.#recoveryIntervalMs;
    const nextAt = consumerResult.hasMore ? completedAt.getTime()
      : Math.min(nextDueAt?.getTime() ?? nextRecoveryAt, nextRecoveryAt);
    await this.store.recordScan(
      this.config.instanceId, completedAt, new Date(Math.max(completedAt.getTime(), nextAt)),
    );
    this.health.recordScan(completedAt);
    void this.monitor.observeQueue(metrics, completedAt);

    this.logger.info("scheduler_cycle_completed", {
      mode: this.config.mode,
      recovery: recoveryDue,
      reconciliation,
      recoveredLeases,
      expiredJobs,
      claimed: consumerResult.claimed,
      processed: consumerResult.processed,
      queue: {
        owner: metrics.owner,
        pending: metrics.pending,
        overdue: metrics.overdue,
        dead: metrics.dead,
      },
    });

    return Math.max(0, nextAt - this.clock().getTime());
  }

  #schedule(delayMs: number): void {
    this.#clearTimer();
    const boundedDelayMs = Math.min(Math.max(0, delayMs), 2_147_483_647);
    this.health.scheduleScan(new Date(this.clock().getTime() + boundedDelayMs));
    this.#timer = setTimeout(() => {
      this.#timer = null;
      void this.#tick();
    }, boundedDelayMs);
    this.#timer.unref();
  }

  #clearTimer(): void {
    if (this.#timer) clearTimeout(this.#timer);
    this.#timer = null;
  }
}

function getErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code.slice(0, 100);
  }
  return "SCHEDULER_CYCLE_FAILED";
}
