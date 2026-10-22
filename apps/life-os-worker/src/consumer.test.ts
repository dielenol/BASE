import { getDigestSchedule, getTodayDigestScheduleKey } from "@life-os/notification-core";
import { describe, expect, it, vi } from "vitest";

import type { WorkerConfig } from "./config.js";
import { NotificationConsumer } from "./consumer.js";
import type {
  ClaimedJob,
  JobCompletion,
  NotificationStore,
  PushDeliveryTarget,
} from "./database.js";
import type { WorkerLogger } from "./logger.js";
import type { PushGateway } from "./push.js";

const now = new Date("2026-08-17T00:00:00.000Z");
const job: ClaimedJob = {
  id: "00000000-0000-4000-8000-000000000001",
  userId: "00000000-0000-4000-8000-000000000002",
  kind: "test",
  scheduleKey: "test:one",
  sourceType: "test",
  sourceId: null,
  revision: 1,
  status: "processing",
  scheduledAt: now,
  expiresAt: new Date(now.getTime() + 10 * 60_000),
  availableAt: now,
  attempts: 1,
  leaseToken: "00000000-0000-4000-8000-000000000003",
  leaseExpiresAt: new Date(now.getTime() + 120_000),
};
const target: PushDeliveryTarget = {
  deliveryId: "00000000-0000-4000-8000-000000000004",
  subscriptionId: "00000000-0000-4000-8000-000000000005",
  subscriptionUpdatedAt: now,
  endpoint: "https://push.example.invalid/subscription",
  p256dh: "p256dh",
  auth: "auth",
  expirationTime: null,
  attempts: 0,
};

function makeConfig(): WorkerConfig {
  return {
    mode: "active",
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

const silentLogger: WorkerLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
};

describe("NotificationConsumer", () => {
  it("settles a fully delivered job as sent", async () => {
    let completion: JobCompletion | null = null;
    const recordDeliverySuccess = vi.fn(async () => undefined);
    const store = {
      claimDueJobs: async () => [job],
      renewLeases: async () => 1,
      verifyClaim: async () => true,
      getOrCreateDeliveryTargets: async () => [target],
      recordDeliverySuccess,
      getDeliverySummary: async () => ({
        pending: 0,
        sent: 1,
        gone: 0,
        dead: 0,
        nextAvailableAt: null,
      }),
      completeJob: async (_job: ClaimedJob, value: JobCompletion) => {
        completion = value;
        return true;
      },
    } as unknown as NotificationStore;
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      { send: async () => ({ status: "sent" }) },
      silentLogger,
      () => now,
    );

    await consumer.runDueBatch(now);

    expect(recordDeliverySuccess).toHaveBeenCalledOnce();
    expect(completion).toMatchObject({ status: "sent", completedAt: now });
  });

  it("settles mixed permanent delivery results as partial", async () => {
    const deadTarget = { ...target, deliveryId: "dead-delivery", subscriptionId: "dead-subscription" };
    let completion: JobCompletion | null = null;
    const recordDeliveryFailure = vi.fn(async () => undefined);
    const store = {
      claimDueJobs: async () => [job],
      renewLeases: async () => 2,
      verifyClaim: async () => true,
      getOrCreateDeliveryTargets: async () => [target, deadTarget],
      recordDeliverySuccess: async () => undefined,
      recordDeliveryFailure,
      getDeliverySummary: async () => ({
        pending: 0,
        sent: 1,
        gone: 0,
        dead: 1,
        nextAvailableAt: null,
      }),
      completeJob: async (_job: ClaimedJob, value: JobCompletion) => {
        completion = value;
        return true;
      },
    } as unknown as NotificationStore;
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      {
        send: async ({ target: deliveryTarget }) =>
          deliveryTarget.deliveryId === deadTarget.deliveryId
            ? { status: "dead", code: "PUSH_403" }
            : { status: "sent" },
      },
      silentLogger,
      () => now,
    );

    await consumer.runDueBatch(now);

    expect(recordDeliveryFailure).toHaveBeenCalledWith(expect.objectContaining({ status: "dead" }));
    expect(completion).toMatchObject({ status: "partial", completedAt: now });
  });

  it("cleans up a gone subscription and skips when no device received it", async () => {
    let completion: JobCompletion | null = null;
    const recordDeliveryGone = vi.fn(async () => undefined);
    const store = {
      claimDueJobs: async () => [job],
      renewLeases: async () => 1,
      verifyClaim: async () => true,
      getOrCreateDeliveryTargets: async () => [target],
      recordDeliveryGone,
      getDeliverySummary: async () => ({
        pending: 0,
        sent: 0,
        gone: 1,
        dead: 0,
        nextAvailableAt: null,
      }),
      completeJob: async (_job: ClaimedJob, value: JobCompletion) => {
        completion = value;
        return true;
      },
    } as unknown as NotificationStore;
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      { send: async () => ({ status: "gone", code: "PUSH_410" }) },
      silentLogger,
      () => now,
    );

    await consumer.runDueBatch(now);

    expect(recordDeliveryGone).toHaveBeenCalledOnce();
    expect(completion).toMatchObject({ status: "skipped", errorCode: "NO_ACTIVE_SUBSCRIPTIONS" });
  });

  it.each([
    ["max attempt", { ...target, attempts: 7 }, job],
    ["expiry boundary", target, { ...job, expiresAt: new Date(now.getTime() + 1) }],
  ])("marks a transient delivery dead at the %s", async (_label, deliveryTarget, claimedJob) => {
    let completion: JobCompletion | null = null;
    const recordDeliveryFailure = vi.fn(async () => undefined);
    const store = {
      claimDueJobs: async () => [claimedJob],
      renewLeases: async () => 1,
      verifyClaim: async () => true,
      getOrCreateDeliveryTargets: async () => [deliveryTarget],
      recordDeliveryFailure,
      getDeliverySummary: async () => ({
        pending: 0,
        sent: 0,
        gone: 0,
        dead: 1,
        nextAvailableAt: null,
      }),
      completeJob: async (_job: ClaimedJob, value: JobCompletion) => {
        completion = value;
        return true;
      },
    } as unknown as NotificationStore;
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      { send: async () => ({ status: "retry", code: "PUSH_503" }) },
      silentLogger,
      () => now,
      () => 0.5,
    );

    await consumer.runDueBatch(now);

    expect(recordDeliveryFailure).toHaveBeenCalledWith(expect.objectContaining({ status: "dead" }));
    expect(completion).toMatchObject({ status: "dead", errorCode: "DELIVERY_FAILED" });
  });

  it("retries only the failed subscription with exponential backoff", async () => {
    let failureAvailableAt: Date | null = null;
    let completion: JobCompletion | null = null;
    const store = {
      claimDueJobs: async () => [job],
      renewLeases: async () => 1,
      verifyClaim: async () => true,
      getOrCreateDeliveryTargets: async () => [target],
      recordDeliveryFailure: async (input: { availableAt: Date }) => {
        failureAvailableAt = input.availableAt;
      },
      getDeliverySummary: async () => ({
        pending: 1,
        sent: 0,
        gone: 0,
        dead: 0,
        nextAvailableAt: failureAvailableAt,
      }),
      completeJob: async (_job: ClaimedJob, value: JobCompletion) => {
        completion = value;
        return true;
      },
    } as unknown as NotificationStore;
    const push: PushGateway = {
      send: vi.fn(async () => ({ status: "retry", code: "PUSH_503" })),
    };
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      push,
      silentLogger,
      () => now,
      () => 0.5,
    );

    const result = await consumer.runDueBatch(now);

    expect(result).toEqual({ claimed: 1, processed: 1, hasMore: false });
    expect(failureAvailableAt?.toISOString()).toBe("2026-08-17T00:00:30.000Z");
    expect(completion).toMatchObject({
      status: "partial",
      availableAt: new Date("2026-08-17T00:00:30.000Z"),
      completedAt: null,
    });
  });

  it("does not send when the claim changes after targets are loaded", async () => {
    let verification = 0;
    const completeJob = vi.fn();
    const push: PushGateway = { send: vi.fn() };
    const store = {
      claimDueJobs: async () => [job],
      renewLeases: async () => 1,
      verifyClaim: async () => {
        verification += 1;
        return verification === 1;
      },
      getOrCreateDeliveryTargets: async () => [target],
      completeJob,
    } as unknown as NotificationStore;
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      push,
      silentLogger,
      () => now,
    );

    await consumer.runDueBatch(now);

    expect(verification).toBe(2);
    expect(push.send).not.toHaveBeenCalled();
    expect(completeJob).not.toHaveBeenCalled();
  });

  it("rechecks Today acknowledgement after targets are loaded and before Push", async () => {
    const scheduleId = "00000000-0000-4000-8000-000000000010";
    const schedule = getDigestSchedule({
      localDate: "2026-08-17",
      localTime: "10:00",
      timeZone: "Asia/Seoul",
    });
    const digestJob: ClaimedJob = {
      ...job,
      kind: "today_digest",
      scheduleKey: getTodayDigestScheduleKey(scheduleId, "2026-08-17"),
      sourceType: "today_digest",
      sourceId: scheduleId,
      scheduledAt: schedule.scheduledAt,
      expiresAt: schedule.expiresAt,
    };
    let contextLoads = 0;
    let completion: JobCompletion | null = null;
    const push: PushGateway = { send: vi.fn() };
    const store = {
      claimDueJobs: async () => [digestJob],
      renewLeases: async () => 1,
      verifyClaim: async () => true,
      loadDigestContext: async () => {
        contextLoads += 1;
        return {
          enabled: true,
          scheduleId,
          scheduleEnabled: true,
          localTime: "10:00",
          onlyIfUnacknowledged: true,
          acknowledgedAt: contextLoads === 1 ? null : now,
          timeZone: "Asia/Seoul",
          tasks: [],
          total: 0,
          overdue: 0,
        };
      },
      getOrCreateDeliveryTargets: async () => [target],
      completeJob: async (_job: ClaimedJob, value: JobCompletion) => {
        completion = value;
        return true;
      },
    } as unknown as NotificationStore;
    const consumer = new NotificationConsumer(
      makeConfig(),
      store,
      push,
      silentLogger,
      () => now,
    );

    await consumer.runDueBatch(now);

    expect(contextLoads).toBe(2);
    expect(push.send).not.toHaveBeenCalled();
    expect(completion).toMatchObject({
      status: "skipped",
      errorCode: "TODAY_ALREADY_ACKNOWLEDGED",
    });
  });

  it("rechecks task completion after loading delivery targets", async () => {
    const schedule = getDigestSchedule({ localDate: "2026-08-17", localTime: "09:00", timeZone: "Asia/Seoul" });
    const sourceId = "00000000-0000-4000-8000-000000000010";
    const workJob: ClaimedJob = { ...job, kind: "task_due", sourceType: "task", sourceId,
      scheduleKey: `task_due:${sourceId}:2026-08-17`, scheduledAt: schedule.scheduledAt, expiresAt: schedule.expiresAt };
    let contextLoads = 0;
    const completeJob = vi.fn(async () => true);
    const push: PushGateway = { send: vi.fn() };
    const store = {
      claimDueJobs: async () => [workJob], renewLeases: async () => 1, verifyClaim: async () => true,
      loadWorkReminderContext: async () => ({
        enabled: true, localTime: "09:00", timeZone: "Asia/Seoul", title: "할 일", deletedAt: null,
        sourceStatus: ++contextLoads === 1 ? "active" : "done", dueOn: "2026-08-17", reviewDueAt: null,
      }),
      getOrCreateDeliveryTargets: async () => [target], completeJob,
    } as unknown as NotificationStore;
    await new NotificationConsumer(makeConfig(), store, push, silentLogger, () => now).runDueBatch(now);
    expect(contextLoads).toBe(2);
    expect(push.send).not.toHaveBeenCalled();
    expect(completeJob).toHaveBeenCalledWith(workJob, expect.objectContaining({ status: "skipped", errorCode: "SOURCE_INACTIVE" }), now);
  });
});

it("does not allocate deliveries or send push for a recovery-suppressed time block", async () => {
  const claimed: ClaimedJob = { ...job, kind: "time_block_reminder", sourceType: "time_block", sourceId: "00000000-0000-4000-8000-000000000006" };
  const getOrCreateDeliveryTargets = vi.fn(async () => [target]);
  let completion: JobCompletion | null = null;
  const store = {
    claimDueJobs: async () => [claimed], renewLeases: async () => 1, verifyClaim: async () => true,
    loadTimeBlockContext: async () => ({ enabled: false, leadMinutes: 10, startsAt: new Date(now.getTime() + 3_600_000), timeZone: "Asia/Seoul", taskTitle: "복구 전송 중지", taskStatus: "active", taskDeletedAt: null }),
    getOrCreateDeliveryTargets,
    completeJob: async (_job: ClaimedJob, value: JobCompletion) => { completion = value; return true; },
  } as unknown as NotificationStore;
  const push: PushGateway = { send: vi.fn(async () => ({ status: "sent" })) };
  const consumer = new NotificationConsumer(makeConfig(), store, push, silentLogger, () => now);
  await consumer.runDueBatch(now);
  expect(completion).toMatchObject({ status: "skipped", errorCode: "PREFERENCE_DISABLED" });
  expect(getOrCreateDeliveryTargets).not.toHaveBeenCalled(); expect(push.send).not.toHaveBeenCalled();
});
