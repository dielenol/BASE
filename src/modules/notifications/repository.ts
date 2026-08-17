import "server-only";

import { randomUUID } from "node:crypto";

import {
  DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
  DEFAULT_TODAY_DIGEST_LOCAL_TIME,
  NOTIFICATION_DISPATCH_CONTROL_ID,
  NOTIFICATION_OWNER_LOCK_KEY,
  NOTIFICATION_RECOVERY_SCAN_INTERVAL_MS,
  getNextDigestSchedule,
  getTestNotificationSchedule,
  getTimeBlockReminderSchedule,
  todayDigestScheduleKey,
  timeBlockReminderScheduleKey,
  testNotificationScheduleKey,
} from "@life-os/notification-core";
import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  like,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import { getDb, getPool } from "@/db/client";
import {
  notificationDispatchControl,
  notificationJobDeliveries,
  notificationJobs,
  notificationPreferences,
  pushSubscriptions,
  tasks,
  timeBlocks,
  users,
  workerHeartbeats,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type { NotificationPreferenceUpdate } from "@/modules/notifications/schemas";

export type NotificationTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];

type TimeBlockReminderSource = {
  id: string;
  userId: string;
  startsAt: Date;
};

const RESCHEDULABLE_STATUSES = ["pending", "processing", "partial", "dead"] as const;

export async function getNotificationOverview(userId: string, now = new Date()) {
  const db = getDb();
  const [preferenceRows, subscriptionRows, jobRows, heartbeatRows, controlRows] =
    await Promise.all([
      db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId)),
      db
        .select({ id: pushSubscriptions.id })
        .from(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, userId),
            or(isNull(pushSubscriptions.expiresAt), gt(pushSubscriptions.expiresAt, now)),
          ),
        ),
      db
        .select({
          id: notificationJobs.id,
          kind: notificationJobs.kind,
          status: notificationJobs.status,
          scheduledAt: notificationJobs.scheduledAt,
          expiresAt: notificationJobs.expiresAt,
          availableAt: notificationJobs.availableAt,
          completedAt: notificationJobs.completedAt,
          lastErrorCode: notificationJobs.lastErrorCode,
          updatedAt: notificationJobs.updatedAt,
        })
        .from(notificationJobs)
        .where(eq(notificationJobs.userId, userId)),
      db
        .select()
        .from(workerHeartbeats)
        .orderBy(desc(workerHeartbeats.updatedAt))
        .limit(1),
      db
        .select({ owner: notificationDispatchControl.owner })
        .from(notificationDispatchControl)
        .where(eq(notificationDispatchControl.id, NOTIFICATION_DISPATCH_CONTROL_ID))
        .limit(1),
    ]);

  const todayDigest = preferenceRows.find((row) => row.kind === "today_digest");
  const timeBlockReminder = preferenceRows.find(
    (row) => row.kind === "time_block_reminder",
  );
  const heartbeat = heartbeatRows[0] ?? null;
  const recentFailures = jobRows
    .filter((job) => job.status === "dead" || job.status === "partial")
    .sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())
    .slice(0, 5)
    .map(({ id, kind, status, scheduledAt, lastErrorCode }) => ({
      id,
      kind,
      status,
      scheduledAt,
      lastErrorCode,
    }));

  return {
    preferences: {
      todayDigest: {
        enabled: todayDigest?.enabled ?? true,
        localTime: todayDigest?.localTime ?? DEFAULT_TODAY_DIGEST_LOCAL_TIME,
      },
      timeBlockReminder: {
        enabled: timeBlockReminder?.enabled ?? true,
        leadMinutes:
          timeBlockReminder?.leadMinutes ?? DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
      },
    },
    diagnostics: {
      activeSubscriptions: subscriptionRows.length,
      worker: heartbeat
        ? {
            status: getWorkerStatus(heartbeat, now),
            mode: heartbeat.mode,
            lastScanAt: heartbeat.lastScanAt,
            lastSuccessAt: heartbeat.lastSuccessAt,
            lastErrorAt: heartbeat.lastErrorAt,
            lastErrorCode: heartbeat.lastErrorCode,
            sourceRevision: heartbeat.sourceRevision,
          }
        : null,
      jobs: {
        pending: jobRows.filter((job) => job.status === "pending").length,
        overdue: jobRows.filter(
          (job) =>
            (
              job.status === "pending" ||
              job.status === "processing" ||
              (job.status === "partial" && job.completedAt === null)
            ) &&
            (job.availableAt > job.scheduledAt ? job.availableAt : job.scheduledAt) < now &&
            job.expiresAt > now,
        ).length,
        dead: jobRows.filter((job) => job.status === "dead").length,
        partial: jobRows.filter((job) => job.status === "partial").length,
      },
      recentFailures,
      dispatchOwner: controlRows[0]?.owner ?? "legacy",
    },
  };
}

export async function updateNotificationPreference(
  userId: string,
  input: NotificationPreferenceUpdate,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const values = input.kind === "today_digest"
      ? {
          userId,
          kind: input.kind,
          enabled: input.enabled,
          localTime: input.localTime,
          leadMinutes: null,
          updatedAt: now,
        }
      : {
          userId,
          kind: input.kind,
          enabled: input.enabled,
          localTime: null,
          leadMinutes: input.leadMinutes,
          updatedAt: now,
        };
    const [preference] = await tx
      .insert(notificationPreferences)
      .values(values)
      .onConflictDoUpdate({
        target: [notificationPreferences.userId, notificationPreferences.kind],
        set: values,
      })
      .returning();
    const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
      tx,
      userId,
      now,
    );

    if (input.kind === "today_digest") {
      const [user] = await tx
        .select({ timeZone: users.timeZone })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (user) {
        await syncTodayDigestJobInTransaction(tx, {
          userId,
          timeZone: user.timeZone,
          enabled: input.enabled && hasActiveSubscription,
          localTime: input.localTime,
          now,
        });
      }
    } else {
      await syncAllTimeBlockReminderJobsInTransaction(tx, {
        userId,
        enabled: input.enabled && hasActiveSubscription,
        leadMinutes: input.leadMinutes,
        now,
      });
    }

    return preference;
  });
}

export async function createTestNotificationJob(userId: string, now = new Date()) {
  return getDb().transaction(async (tx) => {
    const [subscription] = await tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          or(isNull(pushSubscriptions.expiresAt), gt(pushSubscriptions.expiresAt, now)),
        ),
      )
      .limit(1);
    if (!subscription) {
      throw new PublicHttpError(
        409,
        "PUSH_SUBSCRIPTION_MISSING",
        "먼저 이 기기에서 Push 알림을 허용해주세요.",
      );
    }

    const schedule = getTestNotificationSchedule(now);
    const token = randomUUID();
    const [job] = await tx
      .insert(notificationJobs)
      .values({
        userId,
        kind: "test",
        scheduleKey: testNotificationScheduleKey(token),
        sourceType: "test",
        sourceId: null,
        status: "pending",
        scheduledAt: schedule.scheduledAt,
        expiresAt: schedule.expiresAt,
        availableAt: schedule.scheduledAt,
      })
      .returning({ id: notificationJobs.id });
    return job;
  });
}

export async function retryNotificationJob(
  userId: string,
  jobId: string,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const [job] = await tx
      .select()
      .from(notificationJobs)
      .where(and(eq(notificationJobs.id, jobId), eq(notificationJobs.userId, userId)))
      .limit(1)
      .for("update");
    if (!job) {
      throw new PublicHttpError(404, "NOTIFICATION_JOB_NOT_FOUND", "알림 작업을 찾을 수 없습니다.");
    }
    if (job.status !== "dead" && job.status !== "partial") {
      throw new PublicHttpError(
        409,
        "NOTIFICATION_JOB_NOT_RETRYABLE",
        "실패하거나 일부 실패한 알림만 다시 보낼 수 있습니다.",
      );
    }
    if (job.expiresAt <= now) {
      throw new PublicHttpError(
        409,
        "NOTIFICATION_JOB_EXPIRED",
        "이 알림의 유효 시간이 지났습니다.",
      );
    }
    if (job.kind === "time_block_reminder") {
      const [source] = await tx
        .select({ id: timeBlocks.id })
        .from(timeBlocks)
        .innerJoin(tasks, eq(timeBlocks.taskId, tasks.id))
        .where(
          and(
            eq(timeBlocks.id, job.sourceId!),
            eq(timeBlocks.userId, userId),
            gt(timeBlocks.startsAt, now),
            isNull(tasks.deletedAt),
            sql`${tasks.status} not in ('done', 'canceled', 'skipped')`,
          ),
        )
        .limit(1);
      if (!source) {
        throw new PublicHttpError(
          409,
          "NOTIFICATION_SOURCE_UNAVAILABLE",
          "원본 시간 블록이 삭제되었거나 이미 시작됐습니다.",
        );
      }
    }

    const successfulDeliveries = await tx
      .select({
        endpointHash: notificationJobDeliveries.endpointHash,
        attempts: notificationJobDeliveries.attempts,
        availableAt: notificationJobDeliveries.availableAt,
        sentAt: notificationJobDeliveries.sentAt,
      })
      .from(notificationJobDeliveries)
      .where(
        and(
          eq(notificationJobDeliveries.jobId, job.id),
          eq(notificationJobDeliveries.jobRevision, job.revision),
          eq(notificationJobDeliveries.status, "sent"),
        ),
      );

    const [retried] = await tx
      .update(notificationJobs)
      .set({
        revision: sql`${notificationJobs.revision} + 1`,
        status: "pending",
        availableAt: now,
        attempts: 0,
        leaseToken: null,
        leaseExpiresAt: null,
        lastErrorCode: null,
        lastErrorMessage: null,
        completedAt: null,
        updatedAt: now,
      })
      .where(eq(notificationJobs.id, job.id))
      .returning();
    if (successfulDeliveries.length > 0) {
      await tx.insert(notificationJobDeliveries).values(
        successfulDeliveries.map((delivery) => ({
          jobId: job.id,
          jobRevision: retried.revision,
          subscriptionId: null,
          endpointHash: delivery.endpointHash,
          status: "sent" as const,
          attempts: delivery.attempts,
          availableAt: delivery.availableAt,
          sentAt: delivery.sentAt,
          createdAt: now,
          updatedAt: now,
        })),
      );
    }
    return retried;
  });
}

export async function ensureNotificationDefaultsAndSchedulesInTransaction(
  tx: NotificationTransaction,
  userId: string,
  now = new Date(),
) {
  await tx
    .insert(notificationPreferences)
    .values([
      {
        userId,
        kind: "today_digest",
        enabled: true,
        localTime: DEFAULT_TODAY_DIGEST_LOCAL_TIME,
        leadMinutes: null,
      },
      {
        userId,
        kind: "time_block_reminder",
        enabled: true,
        localTime: null,
        leadMinutes: DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
      },
    ])
    .onConflictDoNothing();

  await rebuildNotificationSchedulesInTransaction(tx, userId, now);
}

export async function rebuildNotificationSchedulesInTransaction(
  tx: NotificationTransaction,
  userId: string,
  now = new Date(),
) {
  const user = await tx
    .select({ timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const preferences = await tx
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId));
  const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
    tx,
    userId,
    now,
  );
  const digest = preferences.find((preference) => preference.kind === "today_digest");
  const reminder = preferences.find(
    (preference) => preference.kind === "time_block_reminder",
  );
  if (user[0] && digest?.localTime) {
    await syncTodayDigestJobInTransaction(tx, {
      userId,
      timeZone: user[0].timeZone,
      enabled: digest.enabled && hasActiveSubscription,
      localTime: digest.localTime,
      now,
    });
  } else {
    await cancelDigestJobs(tx, userId, now);
  }
  if (reminder?.leadMinutes) {
    await syncAllTimeBlockReminderJobsInTransaction(tx, {
      userId,
      enabled: reminder.enabled && hasActiveSubscription,
      leadMinutes: reminder.leadMinutes,
      now,
    });
  } else {
    await syncAllTimeBlockReminderJobsInTransaction(tx, {
      userId,
      enabled: false,
      leadMinutes: DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
      now,
    });
  }
}

export async function syncTimeBlockReminderJobInTransaction(
  tx: NotificationTransaction,
  source: TimeBlockReminderSource,
  now = new Date(),
) {
  const preferences = await tx
    .select({
      enabled: notificationPreferences.enabled,
      leadMinutes: notificationPreferences.leadMinutes,
    })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.userId, source.userId),
        eq(notificationPreferences.kind, "time_block_reminder"),
      ),
    )
    .limit(1);
  const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
    tx,
    source.userId,
    now,
  );
  const preference = preferences[0];
  await syncTimeBlockReminderJobWithPreference(tx, source, {
    enabled: Boolean(preference?.enabled && hasActiveSubscription),
    leadMinutes: preference?.leadMinutes ?? DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
    now,
  });
}

export async function cancelTimeBlockReminderJobsInTransaction(
  tx: NotificationTransaction,
  userId: string,
  timeBlockIds: string[],
  now = new Date(),
) {
  if (timeBlockIds.length === 0) return [];
  return tx
    .update(notificationJobs)
    .set({
      revision: sql`${notificationJobs.revision} + 1`,
      status: "canceled",
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationJobs.userId, userId),
        eq(notificationJobs.kind, "time_block_reminder"),
        inArray(notificationJobs.sourceId, timeBlockIds),
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    )
    .returning({ id: notificationJobs.id });
}

export async function rescheduleTodayDigestForTimeZoneInTransaction(
  tx: NotificationTransaction,
  userId: string,
  timeZone: string,
  now = new Date(),
) {
  const preferences = await tx
    .select({
      enabled: notificationPreferences.enabled,
      localTime: notificationPreferences.localTime,
    })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.kind, "today_digest"),
      ),
    )
    .limit(1);
  const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
    tx,
    userId,
    now,
  );
  const preference = preferences[0];
  if (!preference?.localTime) return;
  await syncTodayDigestJobInTransaction(tx, {
    userId,
    timeZone,
    enabled: preference.enabled && hasActiveSubscription,
    localTime: preference.localTime,
    now,
  });
}

export async function getNotificationDispatchOwner() {
  const [control] = await getDb()
    .select({ owner: notificationDispatchControl.owner })
    .from(notificationDispatchControl)
    .where(eq(notificationDispatchControl.id, NOTIFICATION_DISPATCH_CONTROL_ID))
    .limit(1);
  return control?.owner ?? "legacy";
}

export async function withLegacyNotificationDispatchLock<T>(
  dispatch: () => Promise<T>,
) {
  const client = await getPool().connect();
  let locked = false;
  let releaseError: Error | undefined;
  try {
    await client.query("select pg_advisory_lock(hashtext($1))", [
      NOTIFICATION_OWNER_LOCK_KEY,
    ]);
    locked = true;
    const result = await client.query<{ owner: "legacy" | "paused" | "worker" }>(
      `select owner
       from notification_dispatch_control
       where id = $1`,
      [NOTIFICATION_DISPATCH_CONTROL_ID],
    );
    const owner = result.rows[0]?.owner ?? "legacy";
    if (owner !== "legacy") return { status: "skipped" as const, owner };
    return { status: "executed" as const, value: await dispatch() };
  } finally {
    if (locked) {
      try {
        await client.query("select pg_advisory_unlock(hashtext($1))", [
          NOTIFICATION_OWNER_LOCK_KEY,
        ]);
      } catch (error) {
        releaseError = error instanceof Error
          ? error
          : new Error("Failed to release the notification owner lock.");
      }
    }
    client.release(releaseError);
  }
}

async function syncAllTimeBlockReminderJobsInTransaction(
  tx: NotificationTransaction,
  input: {
    userId: string;
    enabled: boolean;
    leadMinutes: number;
    now: Date;
  },
) {
  const blocks = await tx
    .select({ id: timeBlocks.id, userId: timeBlocks.userId, startsAt: timeBlocks.startsAt })
    .from(timeBlocks)
    .where(and(eq(timeBlocks.userId, input.userId), gt(timeBlocks.startsAt, input.now)));
  for (const block of blocks) {
    await syncTimeBlockReminderJobWithPreference(tx, block, input);
  }
  if (!input.enabled) {
    await tx
      .update(notificationJobs)
      .set({
        revision: sql`${notificationJobs.revision} + 1`,
        status: "canceled",
        leaseToken: null,
        leaseExpiresAt: null,
        completedAt: input.now,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(notificationJobs.userId, input.userId),
          eq(notificationJobs.kind, "time_block_reminder"),
          inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
        ),
      );
    return;
  }

  const activeBlockIds = blocks.map((block) => block.id);
  await tx
    .update(notificationJobs)
    .set({
      revision: sql`${notificationJobs.revision} + 1`,
      status: "canceled",
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: input.now,
      updatedAt: input.now,
    })
    .where(
      and(
        eq(notificationJobs.userId, input.userId),
        eq(notificationJobs.kind, "time_block_reminder"),
        activeBlockIds.length > 0
          ? or(
              isNull(notificationJobs.sourceId),
              notInArray(notificationJobs.sourceId, activeBlockIds),
            )
          : undefined,
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    );
}

async function syncTimeBlockReminderJobWithPreference(
  tx: NotificationTransaction,
  source: TimeBlockReminderSource,
  input: { enabled: boolean; leadMinutes: number; now: Date },
) {
  const scheduleKey = timeBlockReminderScheduleKey(source.id);
  if (!input.enabled || source.startsAt <= input.now) {
    await cancelJobByScheduleKey(tx, source.userId, scheduleKey, input.now);
    return;
  }

  const schedule = getTimeBlockReminderSchedule({
    startsAt: source.startsAt,
    leadMinutes: input.leadMinutes,
  });
  const [existing] = await tx
    .select()
    .from(notificationJobs)
    .where(
      and(
        eq(notificationJobs.userId, source.userId),
        eq(notificationJobs.scheduleKey, scheduleKey),
      ),
    )
    .limit(1)
    .for("update");
  const unchanged =
    existing?.scheduledAt.getTime() === schedule.scheduledAt.getTime() &&
    existing.expiresAt.getTime() === schedule.expiresAt.getTime();
  if (
    unchanged &&
    existing &&
    ["pending", "processing", "sent", "skipped", "partial", "dead"].includes(existing.status)
  ) {
    return;
  }

  const values = {
    kind: "time_block_reminder" as const,
    sourceType: "time_block",
    sourceId: source.id,
    status: "pending" as const,
    scheduledAt: schedule.scheduledAt,
    expiresAt: schedule.expiresAt,
    availableAt: schedule.scheduledAt > input.now ? schedule.scheduledAt : input.now,
    attempts: 0,
    leaseToken: null,
    leaseExpiresAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    completedAt: null,
    updatedAt: input.now,
  };
  await tx
    .insert(notificationJobs)
    .values({ userId: source.userId, scheduleKey, ...values })
    .onConflictDoUpdate({
      target: [notificationJobs.userId, notificationJobs.scheduleKey],
      set: { ...values, revision: sql`${notificationJobs.revision} + 1` },
    });
}

async function syncTodayDigestJobInTransaction(
  tx: NotificationTransaction,
  input: {
    userId: string;
    timeZone: string;
    enabled: boolean;
    localTime: string;
    now: Date;
  },
) {
  if (!input.enabled) {
    await cancelDigestJobs(tx, input.userId, input.now);
    return;
  }
  const schedule = getNextDigestSchedule(input);
  const scheduleKey = todayDigestScheduleKey(schedule.localDate);
  await tx
    .update(notificationJobs)
    .set({
      revision: sql`${notificationJobs.revision} + 1`,
      status: "canceled",
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: input.now,
      updatedAt: input.now,
    })
    .where(
      and(
        eq(notificationJobs.userId, input.userId),
        eq(notificationJobs.kind, "today_digest"),
        ne(notificationJobs.scheduleKey, scheduleKey),
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    );

  const [existing] = await tx
    .select()
    .from(notificationJobs)
    .where(
      and(
        eq(notificationJobs.userId, input.userId),
        eq(notificationJobs.scheduleKey, scheduleKey),
      ),
    )
    .limit(1)
    .for("update");
  const unchanged =
    existing?.scheduledAt.getTime() === schedule.scheduledAt.getTime() &&
    existing.expiresAt.getTime() === schedule.expiresAt.getTime();
  if (unchanged && existing && existing.status !== "canceled") return;

  const values = {
    kind: "today_digest" as const,
    sourceType: "today_digest",
    sourceId: null,
    status: "pending" as const,
    scheduledAt: schedule.scheduledAt,
    expiresAt: schedule.expiresAt,
    availableAt: schedule.scheduledAt,
    attempts: 0,
    leaseToken: null,
    leaseExpiresAt: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    completedAt: null,
    updatedAt: input.now,
  };
  await tx
    .insert(notificationJobs)
    .values({ userId: input.userId, scheduleKey, ...values })
    .onConflictDoUpdate({
      target: [notificationJobs.userId, notificationJobs.scheduleKey],
      set: { ...values, revision: sql`${notificationJobs.revision} + 1` },
    });
}

async function cancelDigestJobs(
  tx: NotificationTransaction,
  userId: string,
  now: Date,
) {
  await tx
    .update(notificationJobs)
    .set({
      revision: sql`${notificationJobs.revision} + 1`,
      status: "canceled",
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationJobs.userId, userId),
        like(notificationJobs.scheduleKey, "today-digest:%"),
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    );
}

async function cancelJobByScheduleKey(
  tx: NotificationTransaction,
  userId: string,
  scheduleKey: string,
  now: Date,
) {
  await tx
    .update(notificationJobs)
    .set({
      revision: sql`${notificationJobs.revision} + 1`,
      status: "canceled",
      leaseToken: null,
      leaseExpiresAt: null,
      completedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationJobs.userId, userId),
        eq(notificationJobs.scheduleKey, scheduleKey),
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    );
}

function getWorkerStatus(
  heartbeat: typeof workerHeartbeats.$inferSelect,
  now: Date,
) {
  if (
    !heartbeat.lastScanAt
    || now.getTime() - heartbeat.lastScanAt.getTime()
      > NOTIFICATION_RECOVERY_SCAN_INTERVAL_MS + 2 * 60_000
  ) {
    return "offline" as const;
  }
  if (
    heartbeat.lastErrorAt &&
    (!heartbeat.lastSuccessAt || heartbeat.lastErrorAt > heartbeat.lastSuccessAt)
  ) {
    return "degraded" as const;
  }
  return "healthy" as const;
}

async function hasActivePushSubscriptionInTransaction(
  tx: NotificationTransaction,
  userId: string,
  now: Date,
) {
  const [subscription] = await tx
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.userId, userId),
        or(isNull(pushSubscriptions.expiresAt), gt(pushSubscriptions.expiresAt, now)),
      ),
    )
    .limit(1);
  return Boolean(subscription);
}
