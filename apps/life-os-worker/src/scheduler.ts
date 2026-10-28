import type { WorkerConfig } from "./config.js";
import type { ConsumerRegistry } from "./consumer.js";
import type { NotificationStore } from "./database.js";
import type { WorkerHealthState } from "./health.js";
import type { WorkerLogger } from "./logger.js";
import type { OperationalMonitor } from "./monitoring.js";
import type { BackgroundBudgetDecision } from "@life-os/notification-core";

const FAILURE_RETRY_BASE_MS = 30_000;
const NO_PROGRESS_RETRY_BASE_MS = 30_000;
const CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1_000;

export interface SchedulerHooks {
  budgetGuard: () => Promise<BackgroundBudgetDecision>;
  initialize?: () => Promise<void>;
}

export class NotificationScheduler {
  #running = false;
  #inFlight: Promise<void> | null = null;
  #timer: NodeJS.Timeout | null = null;
  #rerun = false;
  #forceRecovery = true;
  #lastRecoveryAt: number | null = null;
  #lastCleanupAt: number | null = null;
  #consecutiveFailures = 0;
  #consecutiveNoProgress = 0;
  #retryNotBefore = 0;
  #budgetPauseReason: string | null = null;
  #recoveryIntervalMs: number;

  constructor(
    private readonly config: WorkerConfig,
    private readonly store: NotificationStore,
    private readonly consumers: ConsumerRegistry,
    private readonly health: WorkerHealthState,
    private readonly monitor: OperationalMonitor,
    private readonly logger: WorkerLogger,
    private readonly hooks: SchedulerHooks,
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
    // Long pauses can exceed Node's timer limit and need multiple timer legs.
    if (this.#retryNotBefore > this.clock().getTime()) {
      this.#schedule(0);
      return;
    }
    const run = this.#runAndSchedule();
    this.#inFlight = run;
    await run;
  }

  async #runAndSchedule(): Promise<void> {
    let delay = this.config.recoveryIntervalMs;
    try {
      // This check must precede initialization, claims, and even error writes.
      const budget = await Promise.resolve().then(() => this.hooks.budgetGuard()).catch(() => ({
        allowed: false,
        reason: "budget_check_failed",
        retryAfterMs: this.config.idleScanIntervalMs,
      }));
      if (!this.#running) return;
      if (!budget.allowed) {
        delay = Number.isFinite(budget.retryAfterMs)
          ? Math.max(FAILURE_RETRY_BASE_MS, budget.retryAfterMs)
          : this.config.idleScanIntervalMs;
        this.#retryNotBefore = this.clock().getTime() + delay;
        const retryAt = new Date(this.#retryNotBefore);
        this.health.pauseForBudget(budget.reason, retryAt);
        if (this.#budgetPauseReason !== budget.reason) {
          this.logger.warn("worker_budget_paused", { reason: budget.reason, retryAt });
        }
        this.#budgetPauseReason = budget.reason;
        this.#forceRecovery = true;
      } else {
        this.health.clearBudgetPause();
        if (this.#budgetPauseReason !== null) this.logger.info("worker_budget_resumed");
        this.#budgetPauseReason = null;
        await this.hooks.initialize?.();
        // stop() may have arrived while the guard or initialization was pending.
        if (this.#running) delay = await this.#runCycle();
        this.#consecutiveFailures = 0;
        this.#retryNotBefore = 0;
      }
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
      this.#retryNotBefore = this.clock().getTime() + delay;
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
    let nextAt = consumerResult.hasMore ? completedAt.getTime()
      : Math.min(nextDueAt?.getTime() ?? nextRecoveryAt, nextRecoveryAt);
    // SKIP LOCKED can leave already-due work visible while another transaction
    // owns every claim. Back off empty claims without delaying recovery scans.
    const noProgress = consumerResult.claimed === 0 && !consumerResult.hasMore
      && nextDueAt !== null && nextDueAt.getTime() <= completedAt.getTime();
    this.#consecutiveNoProgress = noProgress ? this.#consecutiveNoProgress + 1 : 0;
    if (noProgress) {
      const retryDelay = Math.min(
        NO_PROGRESS_RETRY_BASE_MS * 2 ** Math.min(this.#consecutiveNoProgress - 1, 5),
        this.config.recoveryIntervalMs,
      );
      nextAt = Math.min(completedAt.getTime() + retryDelay, nextRecoveryAt);
    }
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
    // Wake signals coalesce into the existing retry deadline during an outage.
    const boundedDelayMs = Math.min(Math.max(
      0, delayMs, this.#retryNotBefore - this.clock().getTime(),
    ), 2_147_483_647);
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
