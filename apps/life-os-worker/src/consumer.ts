import { randomUUID } from "node:crypto";

import { getNextNotificationRetryAt } from "@life-os/notification-core";

import type { WorkerConfig } from "./config.js";
import type {
  ClaimedJob,
  DeliverySummary,
  NotificationStore,
  PushDeliveryTarget,
} from "./database.js";
import type { WorkerLogger } from "./logger.js";
import { prepareNotification } from "./notification-content.js";
import type { PushGateway, PushMessage } from "./push.js";

export interface ConsumerCycleResult {
  claimed: number;
  processed: number;
  hasMore: boolean;
}

export interface DueWorkConsumer {
  readonly name: string;
  runDueBatch(now: Date): Promise<ConsumerCycleResult>;
}

export class NotificationConsumer implements DueWorkConsumer {
  readonly name = "notifications";

  constructor(
    private readonly config: WorkerConfig,
    private readonly store: NotificationStore,
    private readonly push: PushGateway,
    private readonly logger: WorkerLogger,
    private readonly clock: () => Date = () => new Date(),
    private readonly random: () => number = Math.random,
  ) {}

  async runDueBatch(now: Date): Promise<ConsumerCycleResult> {
    const leaseToken = randomUUID();
    const jobs = await this.store.claimDueJobs({
      now,
      limit: this.config.batchSize,
      leaseToken,
      leaseMs: this.config.leaseMs,
    });
    if (jobs.length === 0) return { claimed: 0, processed: 0, hasMore: false };

    let renewing = false;
    const leaseTimer = setInterval(() => {
      if (renewing) return;
      renewing = true;
      const renewalTime = this.clock();
      void this.store
        .renewLeases(
          jobs.map((job) => job.id),
          leaseToken,
          renewalTime,
          this.config.leaseMs,
        )
        .catch((error) => this.logger.error("notification_lease_renewal_failed", error, {
          jobCount: jobs.length,
        }))
        .finally(() => {
          renewing = false;
        });
    }, Math.max(10_000, Math.floor(this.config.leaseMs / 3)));
    leaseTimer.unref();

    try {
      await mapWithConcurrency(jobs, this.config.jobConcurrency, (job) => this.#process(job));
    } finally {
      clearInterval(leaseTimer);
    }

    return {
      claimed: jobs.length,
      processed: jobs.length,
      hasMore: jobs.length === this.config.batchSize,
    };
  }

  async #process(job: ClaimedJob): Promise<void> {
    try {
      const now = this.clock();
      const prepared = await prepareNotification(this.store, job, now);
      if (prepared.status === "stale") {
        this.logger.warn("notification_claim_stale", { jobId: job.id, revision: job.revision });
        return;
      }
      if (prepared.status === "skip") {
        await this.#complete(job, {
          status: "skipped",
          errorCode: prepared.code,
          errorMessage: "Notification eligibility changed before delivery.",
          completedAt: now,
        }, now);
        return;
      }

      const targets = await this.store.getOrCreateDeliveryTargets(job, now);
      const eligibilityCheckedAt = this.clock();
      const eligible = await prepareNotification(this.store, job, eligibilityCheckedAt);
      if (eligible.status === "stale") {
        this.logger.warn("notification_claim_changed_before_send", {
          jobId: job.id,
          revision: job.revision,
        });
        return;
      }
      if (eligible.status === "skip") {
        await this.#complete(job, {
          status: "skipped",
          errorCode: eligible.code,
          errorMessage: "Notification eligibility changed immediately before delivery.",
          completedAt: eligibilityCheckedAt,
        }, eligibilityCheckedAt);
        return;
      }
      if (!(await this.store.verifyClaim(job))) {
        this.logger.warn("notification_claim_changed_before_send", {
          jobId: job.id,
          revision: job.revision,
        });
        return;
      }
      const deliveryAttempts = await mapWithConcurrency(targets, this.config.pushConcurrency, (target) =>
        this.#deliver(job, target, eligible.message, eligible.urgency));
      if (deliveryAttempts.length > 0 && deliveryAttempts.every((attempted) => !attempted)) {
        return;
      }
      const summary = await this.store.getDeliverySummary(job);
      await this.#settle(job, summary, this.clock());
    } catch (error) {
      const failedAt = this.clock();
      this.logger.error("notification_processing_failed", error, {
        jobId: job.id,
        revision: job.revision,
        kind: job.kind,
      });
      const retryAt = job.attempts >= this.config.maxDeliveryAttempts
        ? null
        : getNextNotificationRetryAt({
            attempt: Math.max(1, job.attempts),
            now: failedAt,
            expiresAt: job.expiresAt,
            random: this.random,
          });
      await this.#complete(job, retryAt
        ? {
            status: "pending",
            availableAt: retryAt,
            errorCode: "PROCESSING_FAILED",
            errorMessage: "The worker will retry this notification.",
            completedAt: null,
          }
        : {
            status: "dead",
            errorCode: "PROCESSING_FAILED",
            errorMessage: "The worker could not complete this notification.",
            completedAt: failedAt,
          }, failedAt).catch((completionError) => {
        this.logger.error("notification_failure_release_failed", completionError, {
          jobId: job.id,
          revision: job.revision,
        });
      });
    }
  }

  async #deliver(
    job: ClaimedJob,
    target: PushDeliveryTarget,
    message: PushMessage,
    urgency: "normal" | "high",
  ): Promise<boolean> {
    if (!(await this.store.verifyClaim(job))) {
      this.logger.warn("notification_claim_changed_before_delivery", {
        jobId: job.id,
        revision: job.revision,
        deliveryId: target.deliveryId,
      });
      return false;
    }
    const now = this.clock();
    const result = await this.push.send({
      target,
      message,
      expiresAt: job.expiresAt,
      urgency,
      now,
    });
    if (result.status === "sent") {
      await this.store.recordDeliverySuccess(target, this.clock());
      return true;
    }
    if (result.status === "gone") {
      await this.store.recordDeliveryGone(target, this.clock());
      return true;
    }

    const attempt = target.attempts + 1;
    const failedAt = this.clock();
    const retryAt = result.status === "retry" && attempt < this.config.maxDeliveryAttempts
      ? getNextNotificationRetryAt({
          attempt,
          now: failedAt,
          expiresAt: job.expiresAt,
          random: this.random,
          ...(result.retryAfterMs === undefined ? {} : { retryAfterMs: result.retryAfterMs }),
        })
      : null;
    await this.store.recordDeliveryFailure({
      target,
      status: retryAt ? "retrying" : "dead",
      availableAt: retryAt ?? job.expiresAt,
      errorCode: result.code,
      errorMessage: retryAt
        ? "The push provider request will be retried."
        : "The push provider request cannot be retried.",
      now: failedAt,
    });
    return true;
  }

  async #settle(job: ClaimedJob, summary: DeliverySummary, now: Date): Promise<void> {
    if (summary.pending > 0 && summary.nextAvailableAt) {
      await this.#complete(job, {
        status: "partial",
        availableAt: summary.nextAvailableAt,
        errorCode: "DELIVERY_RETRY_PENDING",
        errorMessage: "One or more push subscriptions are waiting for retry.",
        completedAt: null,
      }, now);
      return;
    }
    if (summary.sent > 0 && summary.dead > 0) {
      await this.#complete(job, {
        status: "partial",
        availableAt: job.expiresAt,
        errorCode: "DELIVERY_PARTIAL",
        errorMessage: "At least one push subscription failed permanently.",
        completedAt: now,
      }, now);
      return;
    }
    if (summary.sent > 0) {
      await this.#complete(job, { status: "sent", completedAt: now }, now);
      return;
    }
    if (summary.dead > 0) {
      await this.#complete(job, {
        status: "dead",
        errorCode: "DELIVERY_FAILED",
        errorMessage: "Every active push delivery failed permanently.",
        completedAt: now,
      }, now);
      return;
    }
    await this.#complete(job, {
      status: "skipped",
      errorCode: "NO_ACTIVE_SUBSCRIPTIONS",
      errorMessage: "No active push subscription was available.",
      completedAt: now,
    }, now);
  }

  async #complete(
    job: ClaimedJob,
    completion: Parameters<NotificationStore["completeJob"]>[1],
    now: Date,
  ): Promise<void> {
    const completed = await this.store.completeJob(job, completion, now);
    if (!completed) {
      this.logger.warn("notification_completion_lost_lease", {
        jobId: job.id,
        revision: job.revision,
        outcome: completion.status,
      });
    }
  }
}

async function mapWithConcurrency<T, Result>(
  values: readonly T[],
  limit: number,
  work: (value: T) => Promise<Result>,
): Promise<Result[]> {
  let nextIndex = 0;
  const results = new Array<Result>(values.length);
  const workers = Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (nextIndex < values.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await work(values[index] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

export class ConsumerRegistry {
  readonly #consumers = new Map<string, DueWorkConsumer>();

  register(consumer: DueWorkConsumer): void {
    if (this.#consumers.has(consumer.name)) {
      throw new Error(`Consumer already registered: ${consumer.name}`);
    }
    this.#consumers.set(consumer.name, consumer);
  }

  async runDue(now: Date): Promise<ConsumerCycleResult> {
    let claimed = 0;
    let processed = 0;
    let hasMore = false;
    for (const consumer of this.#consumers.values()) {
      const result = await consumer.runDueBatch(now);
      claimed += result.claimed;
      processed += result.processed;
      hasMore ||= result.hasMore;
    }
    return { claimed, processed, hasMore };
  }
}
