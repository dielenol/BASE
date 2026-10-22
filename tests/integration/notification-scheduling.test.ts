import { createHash, randomUUID } from "node:crypto";

import {
  NOTIFICATION_DISPATCH_CONTROL_ID,
  NOTIFICATION_OWNER_LOCK_KEY,
} from "@life-os/notification-core";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  externalCalendars,
  externalEvents,
  notificationDispatchControl,
  notificationJobDeliveries,
  notificationJobs,
  notificationPreferences,
  pushSubscriptions,
  tasks,
  timeBlocks,
  todayDigestAcknowledgements,
  todayDigestSchedules,
  users,
  workerHeartbeats,
} from "@/db/schema";
import { releaseTimeBlocksForEvents } from "@/modules/calendar/repository";
import {
  acknowledgeTodayDigest,
  clearTodayDigestAcknowledgement,
  createTodayDigestSchedule,
  deleteTodayDigestSchedule,
  ensureNotificationDefaultsAndSchedulesInTransaction,
  getNotificationOverview,
  rebuildNotificationSchedulesInTransaction,
  retryNotificationJob,
  syncTimeBlockReminderJobInTransaction,
  updateTodayDigestSchedule,
  updateNotificationPreference,
  withLegacyNotificationDispatchLock,
} from "@/modules/notifications/repository";
import { updateUserTimeZone } from "@/modules/settings/repository";

const now = new Date("2035-01-01T00:00:00.000Z");
let userId: string;
let taskId: string;
let timeBlockId: string;
const heartbeatInstanceId = `notification-test-${randomUUID()}`;
const startsAt = new Date("2035-01-02T03:00:00.000Z");

beforeAll(async () => {
  const [user] = await getDb()
    .insert(users)
    .values({
      email: `notification-${randomUUID()}@life-os.local`,
      timeZone: "Asia/Seoul",
    })
    .returning();
  userId = user.id;
  const [task] = await getDb()
    .insert(tasks)
    .values({ userId, title: "알림 정합성 테스트", status: "active" })
    .returning();
  taskId = task.id;
  const [block] = await getDb()
    .insert(timeBlocks)
    .values({
      userId,
      taskId,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60_000),
      timeZone: "Asia/Seoul",
    })
    .returning();
  timeBlockId = block.id;
});

afterAll(async () => {
  await getDb()
    .delete(workerHeartbeats)
    .where(eq(workerHeartbeats.instanceId, heartbeatInstanceId));
  await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("durable notification scheduling", () => {
  it("preserves an intentionally empty Today digest schedule list through defaults and master toggles", async () => {
    const [emptyScheduleUser] = await getDb()
      .insert(users)
      .values({
        email: `notification-empty-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();

    try {
      await getDb().transaction((tx) =>
        ensureNotificationDefaultsAndSchedulesInTransaction(tx, emptyScheduleUser.id, now),
      );
      const [defaultSchedule] = await getDb()
        .select({ id: todayDigestSchedules.id })
        .from(todayDigestSchedules)
        .where(eq(todayDigestSchedules.userId, emptyScheduleUser.id));

      await deleteTodayDigestSchedule(emptyScheduleUser.id, defaultSchedule.id, now);
      await getDb().transaction((tx) =>
        ensureNotificationDefaultsAndSchedulesInTransaction(tx, emptyScheduleUser.id, now),
      );
      await updateNotificationPreference(
        emptyScheduleUser.id,
        { kind: "today_digest", enabled: false, localTime: "10:00" },
        now,
      );

      await expect(updateNotificationPreference(
        emptyScheduleUser.id,
        { kind: "today_digest", enabled: false, localTime: "11:00" },
        now,
      )).rejects.toMatchObject({
        status: 409,
        code: "TODAY_DIGEST_SCHEDULE_REQUIRED",
      });

      await updateNotificationPreference(
        emptyScheduleUser.id,
        { kind: "today_digest", enabled: true },
        now,
      );

      expect(
        await getDb()
          .select()
          .from(todayDigestSchedules)
          .where(eq(todayDigestSchedules.userId, emptyScheduleUser.id)),
      ).toHaveLength(0);
    } finally {
      await getDb().delete(users).where(eq(users.id, emptyScheduleUser.id));
    }
  });

  it("invalidates only a matching conditional legacy digest claim on acknowledgement", async () => {
    const [legacyUser] = await getDb()
      .insert(users)
      .values({
        email: `notification-legacy-ack-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();
    const leaseToken = randomUUID();
    const legacyScheduleKey = "today-digest:2035-01-01";

    try {
      await getDb().insert(notificationPreferences).values({
        userId: legacyUser.id,
        kind: "today_digest",
        enabled: true,
        localTime: "10:00",
      });
      await getDb().insert(todayDigestSchedules).values([
        {
          userId: legacyUser.id,
          localTime: "10:00",
          enabled: true,
          onlyIfUnacknowledged: false,
        },
        {
          userId: legacyUser.id,
          localTime: "15:00",
          enabled: true,
          onlyIfUnacknowledged: true,
        },
      ]);
      const [legacyJob] = await getDb()
        .insert(notificationJobs)
        .values({
          userId: legacyUser.id,
          kind: "today_digest",
          scheduleKey: legacyScheduleKey,
          sourceType: "today_digest",
          sourceId: null,
          status: "processing",
          scheduledAt: new Date("2035-01-01T01:00:00.000Z"),
          expiresAt: new Date("2035-01-01T05:00:00.000Z"),
          availableAt: new Date("2035-01-01T01:00:00.000Z"),
          leaseToken,
          leaseExpiresAt: new Date("2035-01-01T00:02:00.000Z"),
        })
        .returning();

      await acknowledgeTodayDigest(legacyUser.id, {}, now);
      expect(
        await getDb()
          .select({ status: notificationJobs.status, revision: notificationJobs.revision })
          .from(notificationJobs)
          .where(eq(notificationJobs.id, legacyJob.id)),
      ).toEqual([{ status: "processing", revision: 1 }]);

      await getDb()
        .update(notificationJobs)
        .set({
          scheduledAt: new Date("2035-01-01T06:00:00.000Z"),
          expiresAt: new Date("2035-01-01T10:00:00.000Z"),
        })
        .where(eq(notificationJobs.id, legacyJob.id));
      await acknowledgeTodayDigest(legacyUser.id, {}, now);

      expect(
        await getDb()
          .select({
            status: notificationJobs.status,
            revision: notificationJobs.revision,
            leaseToken: notificationJobs.leaseToken,
          })
          .from(notificationJobs)
          .where(eq(notificationJobs.id, legacyJob.id)),
      ).toEqual([{ status: "canceled", revision: 2, leaseToken: null }]);
    } finally {
      await getDb().delete(users).where(eq(users.id, legacyUser.id));
    }
  });

  it("creates defaults but waits for an active Push subscription before scheduling", async () => {
    await getDb().transaction((tx) =>
      ensureNotificationDefaultsAndSchedulesInTransaction(tx, userId, now),
    );

    expect(
      await getDb()
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId)),
    ).toHaveLength(4);
    expect(
      await getDb()
        .select()
        .from(notificationJobs)
        .where(eq(notificationJobs.userId, userId)),
    ).toHaveLength(0);
    expect(
      await getDb()
        .select({ localTime: todayDigestSchedules.localTime })
        .from(todayDigestSchedules)
        .where(eq(todayDigestSchedules.userId, userId)),
    ).toEqual([{ localTime: "10:00" }]);
  });

  it("idempotently creates and reschedules digest and time-block jobs", async () => {
    await getDb().insert(pushSubscriptions).values({
      userId,
      endpoint: `https://push.example/${randomUUID()}`,
      p256dh: "test-p256dh",
      auth: "test-auth",
    });
    await getDb().transaction((tx) =>
      rebuildNotificationSchedulesInTransaction(tx, userId, now),
    );

    const initial = await getDb()
      .select()
      .from(notificationJobs)
      .where(eq(notificationJobs.userId, userId));
    const [defaultSchedule] = await getDb()
      .select({ id: todayDigestSchedules.id })
      .from(todayDigestSchedules)
      .where(eq(todayDigestSchedules.userId, userId));
    expect(initial).toHaveLength(3);
    expect(initial).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: "today_digest",
        scheduleKey: `today-digest:${defaultSchedule.id}:2035-01-01`,
        sourceId: defaultSchedule.id,
        scheduledAt: new Date("2035-01-01T01:00:00.000Z"),
        revision: 1,
        status: "pending",
      }),
      expect.objectContaining({
        kind: "time_block_reminder",
        scheduleKey: `time-block:${timeBlockId}`,
        scheduledAt: new Date("2035-01-02T02:50:00.000Z"),
        revision: 1,
        status: "pending",
      }),
    ]));

    await getDb().transaction((tx) =>
      rebuildNotificationSchedulesInTransaction(tx, userId, now),
    );
    expect(
      (
        await getDb()
          .select({ revision: notificationJobs.revision })
          .from(notificationJobs)
          .where(eq(notificationJobs.userId, userId))
      ).every((job) => job.revision === 1),
    ).toBe(true);

    await updateNotificationPreference(
      userId,
      { kind: "time_block_reminder", enabled: true, leadMinutes: 30 },
      now,
    );
    const [rescheduled] = await getDb()
      .select()
      .from(notificationJobs)
      .where(
        and(
          eq(notificationJobs.userId, userId),
          eq(notificationJobs.kind, "time_block_reminder"),
        ),
      );
    expect(rescheduled).toMatchObject({
      scheduledAt: new Date("2035-01-02T02:30:00.000Z"),
      revision: 2,
      status: "pending",
    });
  });

  it("adds, edits, acknowledges and removes an independently managed digest schedule", async () => {
    const created = await createTodayDigestSchedule(userId, {
      localTime: "08:00",
      enabled: true,
      onlyIfUnacknowledged: true,
    }, now);
    const createdJobs = await getDb()
      .select({ status: notificationJobs.status })
      .from(notificationJobs)
      .where(eq(notificationJobs.sourceId, created.id));
    expect(createdJobs).toHaveLength(2);
    expect(createdJobs.every((job) => job.status === "pending")).toBe(true);
    await expect(createTodayDigestSchedule(userId, {
      localTime: "08:00",
      enabled: true,
      onlyIfUnacknowledged: false,
    }, now)).rejects.toMatchObject({
      status: 409,
      code: "TODAY_DIGEST_SCHEDULE_DUPLICATE",
    });

    const updated = await updateTodayDigestSchedule(userId, created.id, {
      localTime: "08:05",
      enabled: true,
      onlyIfUnacknowledged: true,
    }, now);
    expect(updated).toMatchObject({ localTime: "08:05", onlyIfUnacknowledged: true });
    const [currentJob] = await getDb()
      .select({ id: notificationJobs.id })
      .from(notificationJobs)
      .where(
        and(
          eq(notificationJobs.sourceId, created.id),
          eq(notificationJobs.status, "pending"),
        ),
      )
      .orderBy(asc(notificationJobs.scheduledAt))
      .limit(1);

    const [stranger] = await getDb()
      .insert(users)
      .values({
        email: `notification-stranger-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();
    try {
      await expect(updateTodayDigestSchedule(stranger.id, created.id, {
        localTime: "08:10",
        enabled: true,
        onlyIfUnacknowledged: true,
      }, now)).rejects.toMatchObject({
        status: 404,
        code: "TODAY_DIGEST_SCHEDULE_NOT_FOUND",
      });
      await expect(acknowledgeTodayDigest(
        stranger.id,
        { notificationJobId: currentJob.id },
        now,
      )).rejects.toMatchObject({
        status: 404,
        code: "NOTIFICATION_JOB_NOT_FOUND",
      });
    } finally {
      await getDb().delete(users).where(eq(users.id, stranger.id));
    }

    const acknowledgement = await acknowledgeTodayDigest(
      userId,
      { notificationJobId: currentJob.id },
      now,
    );
    expect(acknowledgement).toEqual({ localDate: "2035-01-01", acknowledgedAt: now });
    expect(
      await getDb()
        .select({ localDate: todayDigestAcknowledgements.localDate })
        .from(todayDigestAcknowledgements)
        .where(eq(todayDigestAcknowledgements.userId, userId)),
    ).toEqual([{ localDate: "2035-01-01" }]);
    expect(
      await getDb()
        .select({ status: notificationJobs.status })
        .from(notificationJobs)
        .where(eq(notificationJobs.id, currentJob.id)),
    ).toEqual([{ status: "canceled" }]);

    await updateNotificationPreference(
      userId,
      { kind: "today_digest", enabled: false },
      now,
    );
    await clearTodayDigestAcknowledgement(userId, now);
    await updateNotificationPreference(
      userId,
      { kind: "today_digest", enabled: true },
      now,
    );
    expect(
      await getDb()
        .select()
        .from(todayDigestAcknowledgements)
        .where(eq(todayDigestAcknowledgements.userId, userId)),
    ).toHaveLength(0);
    expect(
      await getDb()
        .select({
          status: notificationJobs.status,
          lastErrorCode: notificationJobs.lastErrorCode,
        })
        .from(notificationJobs)
        .where(eq(notificationJobs.id, currentJob.id)),
    ).toEqual([{
      status: "skipped",
      lastErrorCode: "TODAY_ACKNOWLEDGEMENT_CLEARED_AFTER_SCHEDULE",
    }]);
    const futureJobs = await getDb()
      .select({ scheduledAt: notificationJobs.scheduledAt })
      .from(notificationJobs)
      .where(
        and(
          eq(notificationJobs.sourceId, created.id),
          eq(notificationJobs.status, "pending"),
        ),
      );
    expect(futureJobs.length).toBeGreaterThan(0);
    expect(futureJobs.every((job) => job.scheduledAt > now)).toBe(true);

    const overview = await getNotificationOverview(userId, now);
    expect(overview.preferences.todayDigest).toMatchObject({
      todayLocalDate: "2035-01-01",
      todayAcknowledgedAt: null,
      schedules: expect.arrayContaining([
        expect.objectContaining({
          id: created.id,
          localTime: "08:05",
          onlyIfUnacknowledged: true,
          latestJob: expect.objectContaining({ status: "pending" }),
        }),
      ]),
    });

    await deleteTodayDigestSchedule(userId, created.id, now);
    expect(
      await getDb()
        .select()
        .from(todayDigestSchedules)
        .where(eq(todayDigestSchedules.id, created.id)),
    ).toHaveLength(0);
    expect(
      (
        await getDb()
          .select({ status: notificationJobs.status })
          .from(notificationJobs)
          .where(eq(notificationJobs.sourceId, created.id))
      ).some((job) => ["pending", "processing", "partial", "dead"].includes(job.status)),
    ).toBe(false);
  });

  it("commits and rolls back a block update together with its notification job", async () => {
    const committedStartsAt = new Date("2035-01-02T04:00:00.000Z");
    await getDb().transaction(async (tx) => {
      const [block] = await tx
        .update(timeBlocks)
        .set({
          startsAt: committedStartsAt,
          endsAt: new Date("2035-01-02T05:00:00.000Z"),
        })
        .where(eq(timeBlocks.id, timeBlockId))
        .returning();
      await syncTimeBlockReminderJobInTransaction(tx, block, now);
    });

    await expect(
      getDb().transaction(async (tx) => {
        const [block] = await tx
          .update(timeBlocks)
          .set({
            startsAt: new Date("2035-01-02T06:00:00.000Z"),
            endsAt: new Date("2035-01-02T07:00:00.000Z"),
          })
          .where(eq(timeBlocks.id, timeBlockId))
          .returning();
        await syncTimeBlockReminderJobInTransaction(tx, block, now);
        throw new Error("rollback notification update");
      }),
    ).rejects.toThrow("rollback notification update");

    expect(
      await getDb()
        .select({ startsAt: timeBlocks.startsAt })
        .from(timeBlocks)
        .where(eq(timeBlocks.id, timeBlockId)),
    ).toEqual([{ startsAt: committedStartsAt }]);
    expect(
      await getDb()
        .select({
          scheduledAt: notificationJobs.scheduledAt,
          revision: notificationJobs.revision,
        })
        .from(notificationJobs)
        .where(
          and(
            eq(notificationJobs.userId, userId),
            eq(notificationJobs.scheduleKey, `time-block:${timeBlockId}`),
          ),
        ),
    ).toEqual([{
      scheduledAt: new Date("2035-01-02T03:30:00.000Z"),
      revision: 3,
    }]);
  });

  it("cancels schedules when the final Push subscription disappears", async () => {
    await getDb()
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    await getDb().transaction((tx) =>
      rebuildNotificationSchedulesInTransaction(tx, userId, now),
    );
    const jobs = await getDb()
      .select({ status: notificationJobs.status })
      .from(notificationJobs)
      .where(eq(notificationJobs.userId, userId));
    expect(
      jobs.some((job) => ["pending", "processing", "partial", "dead"].includes(job.status)),
    ).toBe(false);
  });

  it("retries only an owned, unexpired dead or partial job with a new revision", async () => {
    await getDb().insert(pushSubscriptions).values({
      userId,
      endpoint: `https://push.example/${randomUUID()}`,
      p256dh: "test-p256dh",
      auth: "test-auth",
    });
    await getDb().transaction((tx) =>
      rebuildNotificationSchedulesInTransaction(tx, userId, now),
    );
    const [job] = await getDb()
      .update(notificationJobs)
      .set({ status: "dead", lastErrorCode: "TEST_FAILURE" })
      .where(
        and(
          eq(notificationJobs.userId, userId),
          eq(notificationJobs.kind, "time_block_reminder"),
        ),
      )
      .returning();
    const [subscription] = await getDb()
      .select({ id: pushSubscriptions.id, endpoint: pushSubscriptions.endpoint })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .limit(1);
    await getDb().insert(notificationJobDeliveries).values({
      jobId: job.id,
      jobRevision: job.revision,
      subscriptionId: subscription.id,
      endpointHash: createHash("sha256").update(subscription.endpoint).digest("hex"),
      status: "sent",
      attempts: 1,
      availableAt: now,
      sentAt: now,
    });

    const retried = await retryNotificationJob(userId, job.id, now);
    expect(retried).toMatchObject({
      id: job.id,
      revision: job.revision + 1,
      status: "pending",
      attempts: 0,
      lastErrorCode: null,
    });
    expect(
      await getDb()
        .select({
          endpointHash: notificationJobDeliveries.endpointHash,
          status: notificationJobDeliveries.status,
        })
        .from(notificationJobDeliveries)
        .where(
          and(
            eq(notificationJobDeliveries.jobId, job.id),
            eq(notificationJobDeliveries.jobRevision, retried.revision),
          ),
        ),
    ).toEqual([{
      endpointHash: createHash("sha256").update(subscription.endpoint).digest("hex"),
      status: "sent",
    }]);
    await expect(retryNotificationJob(randomUUID(), job.id, now)).rejects.toMatchObject({
      status: 404,
      code: "NOTIFICATION_JOB_NOT_FOUND",
    });

    await getDb()
      .update(notificationJobs)
      .set({ status: "dead" })
      .where(eq(notificationJobs.id, job.id));
    const overview = await getNotificationOverview(userId, now);
    expect(overview.diagnostics).toMatchObject({
      activeSubscriptions: 1,
      jobs: { dead: 1 },
      recentFailures: [expect.objectContaining({ id: job.id, lastErrorCode: null })],
    });
  });

  it("cancels the durable job in the same transaction that releases a mirrored block", async () => {
    const [calendar] = await getDb()
      .insert(externalCalendars)
      .values({
        userId,
        googleCalendarId: `notification-calendar-${randomUUID()}`,
        name: "Notification mirror",
        kind: "life_os",
        accessRole: "owner",
      })
      .returning();
    const [task] = await getDb()
      .insert(tasks)
      .values({ userId, title: "삭제될 미러 블록", status: "active" })
      .returning();
    const blockStartsAt = new Date("2035-01-03T03:00:00.000Z");
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendar.id,
        googleEventId: `notification-event-${randomUUID()}`,
        title: task.title,
        startsAt: blockStartsAt,
        endsAt: new Date(blockStartsAt.getTime() + 60 * 60_000),
      })
      .returning();
    const [block] = await getDb()
      .insert(timeBlocks)
      .values({
        userId,
        taskId: task.id,
        externalCalendarId: calendar.id,
        externalEventId: event.id,
        startsAt: blockStartsAt,
        endsAt: new Date(blockStartsAt.getTime() + 60 * 60_000),
        timeZone: "Asia/Seoul",
      })
      .returning();
    await getDb().transaction((tx) =>
      syncTimeBlockReminderJobInTransaction(tx, block, now),
    );

    await releaseTimeBlocksForEvents([event.id]);

    expect(
      await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id)),
    ).toHaveLength(0);
    expect(
      await getDb()
        .select({ status: notificationJobs.status })
        .from(notificationJobs)
        .where(
          and(
            eq(notificationJobs.userId, userId),
            eq(notificationJobs.scheduleKey, `time-block:${block.id}`),
          ),
        ),
    ).toEqual([{ status: "canceled" }]);
  });

  it("reports heartbeat health using the ten-minute recovery scan window", async () => {
    await getDb().insert(workerHeartbeats).values({
      instanceId: heartbeatInstanceId,
      mode: "active",
      sourceRevision: "test-revision",
      lastScanAt: new Date(now.getTime() - 11 * 60_000),
      lastSuccessAt: new Date(now.getTime() - 11 * 60_000),
      updatedAt: now,
    });
    expect((await getNotificationOverview(userId, now)).diagnostics.worker?.status).toBe(
      "healthy",
    );

    await getDb()
      .update(workerHeartbeats)
      .set({ lastScanAt: new Date(now.getTime() - 13 * 60_000), updatedAt: now })
      .where(eq(workerHeartbeats.instanceId, heartbeatInstanceId));
    expect((await getNotificationOverview(userId, now)).diagnostics.worker?.status).toBe(
      "offline",
    );

    await getDb()
      .update(workerHeartbeats)
      .set({
        lastScanAt: now,
        lastSuccessAt: new Date(now.getTime() - 2 * 60_000),
        lastErrorAt: new Date(now.getTime() - 60_000),
        updatedAt: now,
      })
      .where(eq(workerHeartbeats.instanceId, heartbeatInstanceId));
    expect((await getNotificationOverview(userId, now)).diagnostics.worker?.status).toBe(
      "degraded",
    );
  });

  it("keeps a scheduled idle sleep healthy but detects an overdue scan", async () => {
    await getDb().delete(workerHeartbeats).where(eq(workerHeartbeats.instanceId, heartbeatInstanceId));
    await getDb().insert(workerHeartbeats).values({
      instanceId: heartbeatInstanceId,
      mode: "active",
      sourceRevision: "idle-revision",
      lastScanAt: new Date(now.getTime() - 30 * 60_000),
      lastSuccessAt: new Date(now.getTime() - 30 * 60_000),
      nextScanAt: new Date(now.getTime() + 30 * 60_000),
      updatedAt: now,
    });
    expect((await getNotificationOverview(userId, now)).diagnostics.worker?.status).toBe("healthy");
    await getDb().update(workerHeartbeats)
      .set({ nextScanAt: new Date(now.getTime() - 3 * 60_000) })
      .where(eq(workerHeartbeats.instanceId, heartbeatInstanceId));
    expect((await getNotificationOverview(userId, now)).diagnostics.worker?.status).toBe("offline");
  });

  it("holds the owner advisory lock for the full legacy dispatch", async () => {
    await getDb()
      .update(notificationDispatchControl)
      .set({ owner: "legacy", updatedBy: "notification-integration", updatedAt: now })
      .where(eq(notificationDispatchControl.id, NOTIFICATION_DISPATCH_CONTROL_ID));

    let enterDispatch!: () => void;
    let releaseDispatch!: () => void;
    const entered = new Promise<void>((resolve) => {
      enterDispatch = resolve;
    });
    const released = new Promise<void>((resolve) => {
      releaseDispatch = resolve;
    });
    const legacyDispatch = withLegacyNotificationDispatchLock(async () => {
      enterDispatch();
      await released;
      return "sent" as const;
    });
    await entered;

    const contender = await getPool().connect();
    try {
      await contender.query("begin");
      const whileDispatching = await contender.query<{ acquired: boolean }>(
        "select pg_try_advisory_xact_lock(hashtext($1)) as acquired",
        [NOTIFICATION_OWNER_LOCK_KEY],
      );
      expect(whileDispatching.rows[0]?.acquired).toBe(false);
      await contender.query("rollback");

      releaseDispatch();
      await expect(legacyDispatch).resolves.toEqual({
        status: "executed",
        value: "sent",
      });

      await contender.query("begin");
      const afterDispatch = await contender.query<{ acquired: boolean }>(
        "select pg_try_advisory_xact_lock(hashtext($1)) as acquired",
        [NOTIFICATION_OWNER_LOCK_KEY],
      );
      expect(afterDispatch.rows[0]?.acquired).toBe(true);
      await contender.query(
        `update notification_dispatch_control
         set owner = 'paused', updated_by = 'notification-integration', updated_at = $2
         where id = $1`,
        [NOTIFICATION_DISPATCH_CONTROL_ID, now],
      );
      await contender.query("commit");
    } finally {
      releaseDispatch();
      await legacyDispatch.catch(() => undefined);
      await contender.query("rollback").catch(() => undefined);
      contender.release();
      await getDb()
        .update(notificationDispatchControl)
        .set({ owner: "legacy", updatedBy: "notification-integration", updatedAt: now })
        .where(eq(notificationDispatchControl.id, NOTIFICATION_DISPATCH_CONTROL_ID));
    }
  });

  it("does not report a delayed retry as overdue before availableAt", async () => {
    const [job] = await getDb()
      .select()
      .from(notificationJobs)
      .where(
        and(
          eq(notificationJobs.userId, userId),
          eq(notificationJobs.kind, "time_block_reminder"),
        ),
      )
      .limit(1);
    await getDb()
      .update(notificationJobs)
      .set({
        status: "partial",
        scheduledAt: new Date(now.getTime() - 60_000),
        availableAt: new Date(now.getTime() + 60_000),
        completedAt: null,
      })
      .where(eq(notificationJobs.id, job.id));

    expect((await getNotificationOverview(userId, now)).diagnostics.jobs.overdue).toBe(0);
  });

  it("reschedules the digest atomically when the user time zone changes", async () => {
    await expect(
      updateUserTimeZone(userId, "America/Los_Angeles", now),
    ).resolves.toMatchObject({ timeZone: "America/Los_Angeles" });
    const [digest] = await getDb()
      .select({
        scheduleKey: notificationJobs.scheduleKey,
        scheduledAt: notificationJobs.scheduledAt,
      })
      .from(notificationJobs)
      .where(
        and(
          eq(notificationJobs.userId, userId),
          eq(notificationJobs.kind, "today_digest"),
          eq(notificationJobs.status, "pending"),
        ),
      )
      .orderBy(asc(notificationJobs.scheduledAt));

    expect(digest).toEqual({
      scheduleKey: expect.stringMatching(/^today-digest:[^:]+:2035-01-01$/),
      scheduledAt: new Date("2035-01-01T18:00:00.000Z"),
    });
  });
});
