import "server-only";

import { randomUUID } from "node:crypto";

import {
  DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
  DEFAULT_TODAY_DIGEST_LOCAL_TIME,
  DEFAULT_WORK_REMINDER_LOCAL_TIMES,
  WORK_REMINDER_KINDS,
  MAX_TODAY_DIGEST_SCHEDULES,
  NOTIFICATION_DISPATCH_CONTROL_ID,
  NOTIFICATION_OWNER_LOCK_KEY,
  NOTIFICATION_RECOVERY_SCAN_INTERVAL_MS,
  getDateKeyInTimeZone,
  getNextDigestSchedule,
  getDigestSchedule,
  getWorkReminderScheduleKey,
  getWorkReminderSchedules,
  isWorkReminderSourceDue,
  parseWorkReminderScheduleKey,
  getTestNotificationSchedule,
  getTimeBlockReminderSchedule,
  parseTodayDigestScheduleKey,
  todayDigestScheduleKey,
  timeBlockReminderScheduleKey,
  testNotificationScheduleKey,
} from "@life-os/notification-core";
import type { WorkReminderKind } from "@life-os/notification-core";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNull,
  like,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";

import { getDb, getPool } from "@/db/client";
import {
  calendarMutationQueue,
  externalEvents,
  notificationDispatchControl,
  notificationJobDeliveries,
  notificationJobs,
  notificationPreferences,
  projects,
  pushSubscriptions,
  tasks,
  timeBlocks,
  todayDigestAcknowledgements,
  todayDigestSchedules,
  users,
  workerHeartbeats,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type {
  NotificationPreferenceUpdate,
  TodayDigestScheduleInput,
} from "@/modules/notifications/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export type NotificationTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];

export type WorkReminderSync = (kind: WorkReminderKind, sourceIds: string[], now?: Date) => Promise<void>;

export async function withWorkReminderTransaction<T>(
  userId: string,
  work: (tx: NotificationTransaction, sync: WorkReminderSync) => Promise<T>,
) {
  let jobsChanged = false;
  const result = await getDb().transaction((tx) => work(tx, async (kind, sourceIds, now) => {
    const changed = await syncWorkReminderSourcesInTransaction(tx, userId, kind, sourceIds, now);
    jobsChanged ||= changed;
  }));
  // This also runs from recurrence preparation outside a Next request. Only
  // wake after commit; an unavailable worker is handled by its recovery scan.
  if (jobsChanged) await scheduleWorkerWake().catch(() => undefined);
  return result;
}

type TimeBlockReminderSource = {
  id: string;
  userId: string;
  startsAt: Date;
};

const RESCHEDULABLE_STATUSES = ["pending", "processing", "partial", "dead"] as const;

export async function getNotificationOverview(userId: string, now = new Date()) {
  const db = getDb();
  // A canceled job is representative only when its schedule has no other jobs.
  const latestDigestJobs = db.selectDistinctOn([notificationJobs.sourceId], {
    sourceId: notificationJobs.sourceId,
    id: notificationJobs.id,
    status: notificationJobs.status,
    scheduledAt: notificationJobs.scheduledAt,
    completedAt: notificationJobs.completedAt,
    lastErrorCode: notificationJobs.lastErrorCode,
  })
    .from(notificationJobs)
    .innerJoin(todayDigestSchedules, and(
      eq(todayDigestSchedules.id, notificationJobs.sourceId),
      eq(todayDigestSchedules.userId, notificationJobs.userId),
    ))
    .where(and(eq(notificationJobs.userId, userId), eq(notificationJobs.kind, "today_digest")))
    .orderBy(
      asc(notificationJobs.sourceId),
      desc(sql`${notificationJobs.status} <> 'canceled'`),
      desc(notificationJobs.scheduledAt),
      desc(notificationJobs.updatedAt),
    )
    .as("latest_digest_jobs");
  const jobCounts = db.select({
    pending: sql`count(*) filter (where ${notificationJobs.status} = 'pending')`.mapWith(Number).as("pending"),
    overdue: sql`count(*) filter (where (
      ${notificationJobs.status} in ('pending', 'processing')
      or (${notificationJobs.status} = 'partial' and ${notificationJobs.completedAt} is null)
    ) and greatest(${notificationJobs.availableAt}, ${notificationJobs.scheduledAt}) < ${now}
      and ${notificationJobs.expiresAt} > ${now})`.mapWith(Number).as("overdue"),
    dead: sql`count(*) filter (where ${notificationJobs.status} = 'dead')`.mapWith(Number).as("dead"),
    partial: sql`count(*) filter (where ${notificationJobs.status} = 'partial')`.mapWith(Number).as("partial"),
  }).from(notificationJobs).where(and(
    eq(notificationJobs.userId, userId),
    inArray(notificationJobs.status, ["pending", "processing", "partial", "dead"]),
  )).as("job_counts");
  const recentFailures = db.select({
    id: notificationJobs.id,
    kind: notificationJobs.kind,
    status: notificationJobs.status,
    scheduledAt: notificationJobs.scheduledAt,
    lastErrorCode: notificationJobs.lastErrorCode,
    updatedAt: notificationJobs.updatedAt,
  }).from(notificationJobs)
    .where(and(eq(notificationJobs.userId, userId), inArray(notificationJobs.status, ["dead", "partial"])))
    .orderBy(desc(notificationJobs.updatedAt))
    .limit(5)
    .as("recent_failures");
  const [userRows, preferenceRows, scheduleRows, subscriptionRows, diagnosticsRows, heartbeatRows, controlRows] =
    await Promise.all([
      db
        .select({ timeZone: users.timeZone })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
      db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.userId, userId)),
      db
        .select({
          schedule: todayDigestSchedules,
          latestJob: {
            id: latestDigestJobs.id,
            status: latestDigestJobs.status,
            scheduledAt: latestDigestJobs.scheduledAt,
            completedAt: latestDigestJobs.completedAt,
            lastErrorCode: latestDigestJobs.lastErrorCode,
          },
        })
        .from(todayDigestSchedules)
        .leftJoin(latestDigestJobs, eq(latestDigestJobs.sourceId, todayDigestSchedules.id))
        .where(eq(todayDigestSchedules.userId, userId))
        .orderBy(asc(todayDigestSchedules.localTime), asc(todayDigestSchedules.id)),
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
          jobs: {
            pending: jobCounts.pending,
            overdue: jobCounts.overdue,
            dead: jobCounts.dead,
            partial: jobCounts.partial,
          },
          failure: {
            id: recentFailures.id,
            kind: recentFailures.kind,
            status: recentFailures.status,
            scheduledAt: recentFailures.scheduledAt,
            lastErrorCode: recentFailures.lastErrorCode,
          },
        })
        // One statement keeps the counts and failures on the same DB snapshot.
        // The aggregate always supplies one row, even without recent failures.
        .from(jobCounts)
        .leftJoin(recentFailures, sql`true`)
        .orderBy(desc(recentFailures.updatedAt)),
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

  const timeZone = userRows[0]?.timeZone ?? "UTC";
  const todayLocalDate = getDateKeyInTimeZone(now, timeZone);
  const [acknowledgement] = await db
    .select({ acknowledgedAt: todayDigestAcknowledgements.acknowledgedAt })
    .from(todayDigestAcknowledgements)
    .where(
      and(
        eq(todayDigestAcknowledgements.userId, userId),
        eq(todayDigestAcknowledgements.localDate, todayLocalDate),
      ),
    )
    .limit(1);
  const todayDigest = preferenceRows.find((row) => row.kind === "today_digest");
  const timeBlockReminder = preferenceRows.find(
    (row) => row.kind === "time_block_reminder",
  );
  const heartbeat = heartbeatRows[0] ?? null;

  return {
    preferences: {
      todayDigest: {
        enabled: todayDigest?.enabled ?? true,
        localTime: todayDigest?.localTime ?? DEFAULT_TODAY_DIGEST_LOCAL_TIME,
        schedules: scheduleRows.map(({ schedule, latestJob }) => ({
          id: schedule.id,
          localTime: schedule.localTime,
          enabled: schedule.enabled,
          onlyIfUnacknowledged: schedule.onlyIfUnacknowledged,
          latestJob,
        })),
        todayAcknowledgedAt: acknowledgement?.acknowledgedAt ?? null,
        todayLocalDate,
      },
      timeBlockReminder: {
        enabled: timeBlockReminder?.enabled ?? true,
        leadMinutes:
          timeBlockReminder?.leadMinutes ?? DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
      },
      taskDue: {
        enabled: preferenceRows.find((row) => row.kind === "task_due")?.enabled ?? false,
        localTime: preferenceRows.find((row) => row.kind === "task_due")?.localTime ?? DEFAULT_WORK_REMINDER_LOCAL_TIMES.task_due,
      },
      projectReview: {
        enabled: preferenceRows.find((row) => row.kind === "project_review")?.enabled ?? false,
        localTime: preferenceRows.find((row) => row.kind === "project_review")?.localTime ?? DEFAULT_WORK_REMINDER_LOCAL_TIMES.project_review,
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
      jobs: diagnosticsRows[0].jobs,
      recentFailures: diagnosticsRows.flatMap(({ failure }) => failure ? [failure] : []),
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
    const user = await lockNotificationUser(tx, userId);
    const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
      tx,
      userId,
      now,
    );

    if (input.kind === "today_digest") {
      const [existingPreference] = await tx
        .select()
        .from(notificationPreferences)
        .where(
          and(
            eq(notificationPreferences.userId, userId),
            eq(notificationPreferences.kind, "today_digest"),
          ),
        )
        .limit(1);
      let schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
      const requestedLocalTime = input.localTime;

      if (
        schedules.length === 0
        && existingPreference
        && requestedLocalTime
        && requestedLocalTime !== existingPreference.localTime
      ) {
        throw new PublicHttpError(
          409,
          "TODAY_DIGEST_SCHEDULE_REQUIRED",
          "Today 요약 시각을 먼저 추가해주세요.",
        );
      }

      if (schedules.length === 0 && !existingPreference) {
        const [schedule] = await tx
          .insert(todayDigestSchedules)
          .values({
            userId,
            localTime: requestedLocalTime ?? DEFAULT_TODAY_DIGEST_LOCAL_TIME,
            enabled: true,
            onlyIfUnacknowledged: false,
            updatedAt: now,
          })
          .returning();
        schedules = [schedule];
      } else if (
        schedules.length > 0
        && requestedLocalTime
        && requestedLocalTime !== existingPreference?.localTime
      ) {
        const target = schedules.find((schedule) => schedule.enabled) ?? schedules[0];
        const duplicate = schedules.find(
          (schedule) => schedule.id !== target.id && schedule.localTime === requestedLocalTime,
        );
        if (duplicate) throw duplicateScheduleTimeError();
        const [updatedSchedule] = await tx
          .update(todayDigestSchedules)
          .set({ localTime: requestedLocalTime, updatedAt: now })
          .where(eq(todayDigestSchedules.id, target.id))
          .returning();
        schedules = schedules.map((schedule) =>
          schedule.id === target.id ? updatedSchedule : schedule,
        );
      }

      const localTime = getDigestProjectionLocalTime(schedules);
      const values = {
        userId,
        kind: "today_digest" as const,
        enabled: input.enabled,
        localTime,
        leadMinutes: null,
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
      await syncAllTodayDigestJobsInTransaction(tx, {
        userId,
        timeZone: user.timeZone,
        enabled: input.enabled && hasActiveSubscription,
        schedules,
        now,
      });
      return preference;
    }

    if (input.kind === "task_due" || input.kind === "project_review") {
      const values = { userId, kind: input.kind, enabled: input.enabled, localTime: input.localTime, leadMinutes: null, updatedAt: now };
      const [preference] = await tx.insert(notificationPreferences).values(values)
        .onConflictDoUpdate({ target: [notificationPreferences.userId, notificationPreferences.kind], set: values }).returning();
      await syncWorkReminderJobsInTransaction(tx, {
        userId, kind: input.kind, enabled: input.enabled && hasActiveSubscription,
        localTime: input.localTime, timeZone: user.timeZone, now,
      });
      return preference;
    }

    const values = {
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
    await syncAllTimeBlockReminderJobsInTransaction(tx, {
      userId,
      enabled: input.enabled && hasActiveSubscription,
      leadMinutes: input.leadMinutes,
      now,
    });
    return preference;
  });
}

export async function createTodayDigestSchedule(
  userId: string,
  input: TodayDigestScheduleInput,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const user = await lockNotificationUser(tx, userId);
    const schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
    if (schedules.length >= MAX_TODAY_DIGEST_SCHEDULES) {
      throw new PublicHttpError(
        409,
        "TODAY_DIGEST_SCHEDULE_LIMIT",
        `Today 요약 시각은 최대 ${MAX_TODAY_DIGEST_SCHEDULES}개까지 추가할 수 있습니다.`,
      );
    }
    if (schedules.some((schedule) => schedule.localTime === input.localTime)) {
      throw duplicateScheduleTimeError();
    }

    await ensureTodayDigestPreferenceInTransaction(tx, userId, now);
    const [schedule] = await tx
      .insert(todayDigestSchedules)
      .values({ userId, ...input, updatedAt: now })
      .returning();
    const allSchedules = [...schedules, schedule];
    const preference = await syncDigestPreferenceProjectionInTransaction(
      tx,
      userId,
      allSchedules,
      now,
    );
    const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
      tx,
      userId,
      now,
    );
    await syncAllTodayDigestJobsInTransaction(tx, {
      userId,
      timeZone: user.timeZone,
      enabled: preference.enabled && hasActiveSubscription,
      schedules: allSchedules,
      now,
    });
    return schedule;
  });
}

export async function updateTodayDigestSchedule(
  userId: string,
  scheduleId: string,
  input: TodayDigestScheduleInput,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const user = await lockNotificationUser(tx, userId);
    const schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
    const current = schedules.find((schedule) => schedule.id === scheduleId);
    if (!current) throw scheduleNotFoundError();
    if (
      schedules.some(
        (schedule) =>
          schedule.id !== scheduleId && schedule.localTime === input.localTime,
      )
    ) {
      throw duplicateScheduleTimeError();
    }

    const [schedule] = await tx
      .update(todayDigestSchedules)
      .set({ ...input, updatedAt: now })
      .where(
        and(
          eq(todayDigestSchedules.id, scheduleId),
          eq(todayDigestSchedules.userId, userId),
        ),
      )
      .returning();
    const allSchedules = schedules.map((candidate) =>
      candidate.id === schedule.id ? schedule : candidate,
    );
    const preference = await syncDigestPreferenceProjectionInTransaction(
      tx,
      userId,
      allSchedules,
      now,
    );
    const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
      tx,
      userId,
      now,
    );
    await syncAllTodayDigestJobsInTransaction(tx, {
      userId,
      timeZone: user.timeZone,
      enabled: preference.enabled && hasActiveSubscription,
      schedules: allSchedules,
      now,
    });
    return schedule;
  });
}

export async function deleteTodayDigestSchedule(
  userId: string,
  scheduleId: string,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    await lockNotificationUser(tx, userId);
    const schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
    const schedule = schedules.find((candidate) => candidate.id === scheduleId);
    if (!schedule) throw scheduleNotFoundError();

    await cancelDigestJobs(tx, userId, now, scheduleId);
    await tx
      .delete(todayDigestSchedules)
      .where(
        and(
          eq(todayDigestSchedules.id, scheduleId),
          eq(todayDigestSchedules.userId, userId),
        ),
      );
    await syncDigestPreferenceProjectionInTransaction(
      tx,
      userId,
      schedules.filter((candidate) => candidate.id !== scheduleId),
      now,
    );
    return schedule;
  });
}

export async function getTodayDigestAcknowledgement(
  userId: string,
  timeZone: string,
  now = new Date(),
) {
  const localDate = getDateKeyInTimeZone(now, timeZone);
  const [acknowledgement] = await getDb()
    .select({ acknowledgedAt: todayDigestAcknowledgements.acknowledgedAt })
    .from(todayDigestAcknowledgements)
    .where(
      and(
        eq(todayDigestAcknowledgements.userId, userId),
        eq(todayDigestAcknowledgements.localDate, localDate),
      ),
    )
    .limit(1);
  return { localDate, acknowledgedAt: acknowledgement?.acknowledgedAt ?? null };
}

export async function acknowledgeTodayDigest(
  userId: string,
  input: { notificationJobId?: string },
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const user = await lockNotificationUser(tx, userId);
    const currentLocalDate = getDateKeyInTimeZone(now, user.timeZone);
    let localDate = currentLocalDate;

    if (input.notificationJobId) {
      const [job] = await tx
        .select({
          kind: notificationJobs.kind,
          scheduleKey: notificationJobs.scheduleKey,
          sourceId: notificationJobs.sourceId,
        })
        .from(notificationJobs)
        .where(
          and(
            eq(notificationJobs.id, input.notificationJobId),
            eq(notificationJobs.userId, userId),
          ),
        )
        .limit(1);
      if (!job) {
        throw new PublicHttpError(
          404,
          "NOTIFICATION_JOB_NOT_FOUND",
          "알림 작업을 찾을 수 없습니다.",
        );
      }
      const parsed = job.kind === "today_digest"
        ? parseTodayDigestScheduleKey(job.scheduleKey)
        : null;
      if (!parsed || (parsed.scheduleId && parsed.scheduleId !== job.sourceId)) {
        throw new PublicHttpError(
          409,
          "NOTIFICATION_JOB_NOT_TODAY_DIGEST",
          "Today 요약 알림만 확인 처리할 수 있습니다.",
        );
      }
      if (parsed.localDate !== currentLocalDate) {
        throw new PublicHttpError(
          409,
          "TODAY_DIGEST_NOT_CURRENT",
          "현재 날짜의 Today 요약만 확인 처리할 수 있습니다.",
        );
      }
      localDate = parsed.localDate;
    }

    const [acknowledgement] = await tx
      .insert(todayDigestAcknowledgements)
      .values({ userId, localDate, acknowledgedAt: now })
      .onConflictDoUpdate({
        target: [
          todayDigestAcknowledgements.userId,
          todayDigestAcknowledgements.localDate,
        ],
        set: { acknowledgedAt: now },
      })
      .returning({
        localDate: todayDigestAcknowledgements.localDate,
        acknowledgedAt: todayDigestAcknowledgements.acknowledgedAt,
      });

    const conditionalSchedules = await tx
      .select({ id: todayDigestSchedules.id })
      .from(todayDigestSchedules)
      .where(
        and(
          eq(todayDigestSchedules.userId, userId),
          eq(todayDigestSchedules.enabled, true),
          eq(todayDigestSchedules.onlyIfUnacknowledged, true),
        ),
      );
    if (conditionalSchedules.length > 0) {
      const matchingConditionalLegacySchedule = sql<boolean>`exists (
        select 1
        from ${todayDigestSchedules}
        where ${todayDigestSchedules.userId} = ${notificationJobs.userId}
          and ${todayDigestSchedules.enabled} = true
          and ${todayDigestSchedules.onlyIfUnacknowledged} = true
          and ${todayDigestSchedules.localTime} = to_char(
            ${notificationJobs.scheduledAt} at time zone ${user.timeZone},
            'HH24:MI'
          )
      )`;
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
            eq(notificationJobs.kind, "today_digest"),
            or(
              and(
                inArray(
                  notificationJobs.sourceId,
                  conditionalSchedules.map((schedule) => schedule.id),
                ),
                like(notificationJobs.scheduleKey, `today-digest:%:${localDate}`),
              ),
              and(
                isNull(notificationJobs.sourceId),
                eq(notificationJobs.scheduleKey, `today-digest:${localDate}`),
                matchingConditionalLegacySchedule,
              ),
            ),
            inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
          ),
        );
    }
    return acknowledgement;
  });
}

export async function clearTodayDigestAcknowledgement(
  userId: string,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const user = await lockNotificationUser(tx, userId);
    const localDate = getDateKeyInTimeZone(now, user.timeZone);
    await tx
      .delete(todayDigestAcknowledgements)
      .where(
        and(
          eq(todayDigestAcknowledgements.userId, userId),
          eq(todayDigestAcknowledgements.localDate, localDate),
        ),
      );

    const [preference] = await tx
      .select({ enabled: notificationPreferences.enabled })
      .from(notificationPreferences)
      .where(
        and(
          eq(notificationPreferences.userId, userId),
          eq(notificationPreferences.kind, "today_digest"),
        ),
      )
      .limit(1);
    const schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
    const elapsedConditionalScheduleIds = schedules
      .filter((schedule) => schedule.onlyIfUnacknowledged)
      .map((schedule) => schedule.id);
    if (elapsedConditionalScheduleIds.length > 0) {
      await tx
        .update(notificationJobs)
        .set({
          revision: sql`${notificationJobs.revision} + 1`,
          status: "skipped",
          leaseToken: null,
          leaseExpiresAt: null,
          lastErrorCode: "TODAY_ACKNOWLEDGEMENT_CLEARED_AFTER_SCHEDULE",
          lastErrorMessage: null,
          completedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(notificationJobs.userId, userId),
            eq(notificationJobs.kind, "today_digest"),
            eq(notificationJobs.status, "canceled"),
            inArray(notificationJobs.sourceId, elapsedConditionalScheduleIds),
            like(notificationJobs.scheduleKey, `today-digest:%:${localDate}`),
            lte(notificationJobs.scheduledAt, now),
            gt(notificationJobs.expiresAt, now),
          ),
        );
    }
    const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
      tx,
      userId,
      now,
    );
    await syncAllTodayDigestJobsInTransaction(tx, {
      userId,
      timeZone: user.timeZone,
      enabled: Boolean(preference?.enabled && hasActiveSubscription),
      schedules,
      now,
      futureOnly: true,
    });
    return { localDate };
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
    if (job.kind === "today_digest" && job.sourceId) {
      const parsed = parseTodayDigestScheduleKey(job.scheduleKey);
      const [source] = await tx
        .select({
          enabled: todayDigestSchedules.enabled,
          onlyIfUnacknowledged: todayDigestSchedules.onlyIfUnacknowledged,
          masterEnabled: notificationPreferences.enabled,
        })
        .from(todayDigestSchedules)
        .innerJoin(
          notificationPreferences,
          and(
            eq(notificationPreferences.userId, todayDigestSchedules.userId),
            eq(notificationPreferences.kind, "today_digest"),
          ),
        )
        .where(
          and(
            eq(todayDigestSchedules.id, job.sourceId),
            eq(todayDigestSchedules.userId, userId),
          ),
        )
        .limit(1);
      if (!source?.enabled || !source.masterEnabled || !parsed) {
        throw new PublicHttpError(
          409,
          "NOTIFICATION_SOURCE_UNAVAILABLE",
          "Today 요약 시각이 삭제되었거나 비활성화되었습니다.",
        );
      }
      if (source.onlyIfUnacknowledged) {
        const [acknowledgement] = await tx
          .select({ userId: todayDigestAcknowledgements.userId })
          .from(todayDigestAcknowledgements)
          .where(
            and(
              eq(todayDigestAcknowledgements.userId, userId),
              eq(todayDigestAcknowledgements.localDate, parsed.localDate),
            ),
          )
          .limit(1);
        if (acknowledgement) {
          throw new PublicHttpError(
            409,
            "TODAY_DIGEST_ALREADY_ACKNOWLEDGED",
            "이미 확인한 날짜의 후속 요약은 다시 보낼 수 없습니다.",
          );
        }
      }
    }

    if (job.kind === "task_due" || job.kind === "project_review") {
      const parsed = parseWorkReminderScheduleKey(job.scheduleKey);
      const [preference] = await tx.select().from(notificationPreferences).where(and(
        eq(notificationPreferences.userId, userId), eq(notificationPreferences.kind, job.kind),
      )).limit(1);
      const [user] = await tx.select({ timeZone: users.timeZone }).from(users).where(eq(users.id, userId)).limit(1);
      const source = (await readWorkReminderSources(tx, userId, job.kind)).find((row) => row.id === job.sourceId);
      const localDate = user ? getDateKeyInTimeZone(now, user.timeZone) : null;
      const expected = parsed && user && preference?.localTime
        ? getDigestSchedule({ localDate: parsed.localDate, localTime: preference.localTime, timeZone: user.timeZone }) : null;
      if (!preference?.enabled || !parsed || !source || !localDate
        || parsed.kind !== job.kind || parsed.sourceId !== job.sourceId || parsed.localDate !== localDate
        || job.sourceType !== (job.kind === "task_due" ? "task" : "project")
        || !expected || expected.scheduledAt.getTime() !== job.scheduledAt.getTime()
        || expected.expiresAt.getTime() !== job.expiresAt.getTime()
        || !isWorkReminderSourceDue({ ...source, kind: job.kind, localDate, at: now })) {
        throw new PublicHttpError(409, "NOTIFICATION_SOURCE_UNAVAILABLE", "알림 설정 또는 원본 작업·프로젝트가 변경되어 다시 보낼 수 없습니다.");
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
  options: { createDigestScheduleWhenMissing?: boolean } = {},
) {
  await lockNotificationUser(tx, userId);
  const [existingDigestPreference] = await tx
    .select({ localTime: notificationPreferences.localTime })
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.userId, userId),
        eq(notificationPreferences.kind, "today_digest"),
      ),
    )
    .limit(1);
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
      ...WORK_REMINDER_KINDS.map((kind) => ({
        userId, kind, enabled: false, localTime: DEFAULT_WORK_REMINDER_LOCAL_TIMES[kind], leadMinutes: null,
      })),
    ])
    .onConflictDoNothing();

  let schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
  if (
    schedules.length === 0
    && (!existingDigestPreference || options.createDigestScheduleWhenMissing)
  ) {
    const [schedule] = await tx
      .insert(todayDigestSchedules)
      .values({
        userId,
        localTime: existingDigestPreference?.localTime ?? DEFAULT_TODAY_DIGEST_LOCAL_TIME,
        enabled: true,
        onlyIfUnacknowledged: false,
        updatedAt: now,
      })
      .onConflictDoNothing()
      .returning();
    schedules = schedule
      ? [schedule]
      : await getTodayDigestSchedulesInTransaction(tx, userId);
  }
  await syncDigestPreferenceProjectionInTransaction(tx, userId, schedules, now);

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
  const schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
  if (user[0] && digest) {
    await syncAllTodayDigestJobsInTransaction(tx, {
      userId,
      timeZone: user[0].timeZone,
      enabled: digest.enabled && hasActiveSubscription,
      schedules,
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
  for (const kind of WORK_REMINDER_KINDS) {
    const preference = preferences.find((row) => row.kind === kind);
    await syncWorkReminderJobsInTransaction(tx, {
      userId, kind, enabled: Boolean(preference?.enabled && hasActiveSubscription && user[0]),
      localTime: preference?.localTime ?? DEFAULT_WORK_REMINDER_LOCAL_TIMES[kind],
      timeZone: user[0]?.timeZone ?? "UTC", now,
    });
  }
}

async function readWorkReminderSources(tx: NotificationTransaction, userId: string, kind: WorkReminderKind, sourceIds?: string[]) {
  if (kind === "task_due") {
    const rows = await tx.select({ id: tasks.id, dueOn: tasks.dueOn }).from(tasks).where(and(
      eq(tasks.userId, userId), isNull(tasks.deletedAt), sql`${tasks.dueOn} is not null`,
      notInArray(tasks.status, ["done", "canceled", "skipped"]),
      sourceIds ? inArray(tasks.id, sourceIds) : undefined,
    ));
    return rows.map((row) => ({ ...row, reviewDueAt: null as Date | null }));
  }
  const rows = await tx.select({
    id: projects.id,
    reviewDueAt: sql<Date>`coalesce(${projects.lastReviewedAt}, ${projects.createdAt}) + ${projects.reviewIntervalDays} * interval '24 hours'`.mapWith(projects.createdAt),
  }).from(projects).where(and(
    eq(projects.userId, userId), isNull(projects.deletedAt), inArray(projects.status, ["active", "on_hold"]),
    sourceIds ? inArray(projects.id, sourceIds) : undefined,
  ));
  return rows.map((row) => ({ ...row, dueOn: null as string | null }));
}

export async function syncWorkReminderSourcesInTransaction(
  tx: NotificationTransaction,
  userId: string,
  kind: WorkReminderKind,
  sourceIds: string[],
  now = new Date(),
) {
  if (sourceIds.length === 0) return false;
  const [preference] = await tx.select({ localTime: notificationPreferences.localTime, timeZone: users.timeZone })
    .from(notificationPreferences).innerJoin(users, eq(users.id, notificationPreferences.userId))
    .where(and(eq(notificationPreferences.userId, userId), eq(notificationPreferences.kind, kind), eq(notificationPreferences.enabled, true)))
    .limit(1);
  if (!preference?.localTime) return false;
  const enabled = await hasActivePushSubscriptionInTransaction(tx, userId, now);
  return syncWorkReminderJobsInTransaction(tx, {
    userId, kind, enabled, localTime: preference.localTime, timeZone: preference.timeZone,
    sourceIds: [...new Set(sourceIds)], now,
  });
}

async function syncWorkReminderJobsInTransaction(tx: NotificationTransaction, input: {
  userId: string; kind: WorkReminderKind; enabled: boolean; localTime: string; timeZone: string; now: Date; sourceIds?: string[];
}) {
  const validKeys: string[] = [];
  let changed = false;
  if (input.enabled) {
    const sources = await readWorkReminderSources(tx, input.userId, input.kind, input.sourceIds);
    for (const source of sources) {
      for (const schedule of getWorkReminderSchedules({ ...input, ...source })) {
        const scheduleKey = getWorkReminderScheduleKey(input.kind, source.id, schedule.localDate);
        validKeys.push(scheduleKey);
        const values = {
          kind: input.kind, sourceType: input.kind === "task_due" ? "task" : "project", sourceId: source.id,
          status: "pending" as const, scheduledAt: schedule.scheduledAt, expiresAt: schedule.expiresAt,
          availableAt: schedule.scheduledAt > input.now ? schedule.scheduledAt : input.now,
          attempts: 0, leaseToken: null, leaseExpiresAt: null, completedAt: null,
          lastErrorCode: null, lastErrorMessage: null, updatedAt: input.now,
        };
        // Once dispatch has begun, a preference edit must not start another
        // delivery for the same source and local date. Explicit retries retain
        // successful endpoints through retryNotificationJob's existing path.
        const written = await tx.insert(notificationJobs).values({ userId: input.userId, scheduleKey, ...values })
          .onConflictDoUpdate({
            target: [notificationJobs.userId, notificationJobs.scheduleKey],
            set: { ...values, revision: sql`${notificationJobs.revision} + 1` },
            setWhere: sql`${notificationJobs.attempts} = 0
              and ${notificationJobs.status} not in ('sent', 'processing')
              and not exists (select 1 from notification_job_deliveries as delivery where delivery.job_id = ${notificationJobs.id} and delivery.status = 'sent')
              and (${notificationJobs.scheduledAt} <> ${schedule.scheduledAt}
                or ${notificationJobs.expiresAt} <> ${schedule.expiresAt}
                or ${notificationJobs.status} = 'canceled')`,
          }).returning({ id: notificationJobs.id });
        changed ||= written.length > 0;
      }
    }
  }
  const canceled = await tx.update(notificationJobs).set({
    revision: sql`${notificationJobs.revision} + 1`, status: "canceled",
    leaseToken: null, leaseExpiresAt: null, completedAt: input.now, updatedAt: input.now,
  }).where(and(
    eq(notificationJobs.userId, input.userId), eq(notificationJobs.kind, input.kind),
    input.sourceIds ? inArray(notificationJobs.sourceId, input.sourceIds) : undefined,
    inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
    validKeys.length ? notInArray(notificationJobs.scheduleKey, validKeys) : undefined,
  )).returning({ id: notificationJobs.id });
  return changed || canceled.length > 0;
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
    .select()
    .from(notificationPreferences)
    .where(
      and(
        eq(notificationPreferences.userId, userId),
        inArray(notificationPreferences.kind, ["today_digest", ...WORK_REMINDER_KINDS]),
      ),
    );
  const hasActiveSubscription = await hasActivePushSubscriptionInTransaction(
    tx,
    userId,
    now,
  );
  const preference = preferences.find((row) => row.kind === "today_digest");
  const schedules = await getTodayDigestSchedulesInTransaction(tx, userId);
  if (preference) {
    await syncAllTodayDigestJobsInTransaction(tx, {
      userId, timeZone, enabled: preference.enabled && hasActiveSubscription, schedules, now,
    });
  }
  for (const kind of WORK_REMINDER_KINDS) {
    const workPreference = preferences.find((row) => row.kind === kind);
    await syncWorkReminderJobsInTransaction(tx, {
      userId, kind, timeZone, now,
      enabled: Boolean(workPreference?.enabled && hasActiveSubscription),
      localTime: workPreference?.localTime ?? DEFAULT_WORK_REMINDER_LOCAL_TIMES[kind],
    });
  }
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
  const [blocked] = await tx.select({ id: timeBlocks.id }).from(timeBlocks)
    .leftJoin(externalEvents, eq(externalEvents.id, timeBlocks.externalEventId))
    .where(and(eq(timeBlocks.id, source.id), eq(timeBlocks.userId, source.userId), or(
      inArray(timeBlocks.syncState, ["failed", "conflict", "deleted"]),
      eq(externalEvents.recoveryRequired, true),
      sql`exists (select 1 from ${calendarMutationQueue} where ${calendarMutationQueue.externalEventId} = ${timeBlocks.externalEventId} and ${calendarMutationQueue.status} in ('paused', 'conflict'))`,
    ))).limit(1);
  const scheduleKey = timeBlockReminderScheduleKey(source.id);
  if (blocked || !input.enabled || source.startsAt <= input.now) {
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

async function syncAllTodayDigestJobsInTransaction(
  tx: NotificationTransaction,
  input: {
    userId: string;
    timeZone: string;
    enabled: boolean;
    schedules: (typeof todayDigestSchedules.$inferSelect)[];
    now: Date;
    futureOnly?: boolean;
  },
) {
  if (!input.enabled) {
    await cancelDigestJobs(tx, input.userId, input.now);
    return;
  }

  for (const schedule of input.schedules) {
    await syncTodayDigestScheduleJobsInTransaction(tx, {
      userId: input.userId,
      timeZone: input.timeZone,
      enabled: input.enabled,
      schedule,
      now: input.now,
      futureOnly: input.futureOnly,
    });
  }

  const scheduleIds = input.schedules.map((schedule) => schedule.id);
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
        scheduleIds.length > 0
          ? or(
              isNull(notificationJobs.sourceId),
              notInArray(notificationJobs.sourceId, scheduleIds),
            )
          : undefined,
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    );
}

async function syncTodayDigestScheduleJobsInTransaction(
  tx: NotificationTransaction,
  input: {
    userId: string;
    timeZone: string;
    enabled: boolean;
    schedule: typeof todayDigestSchedules.$inferSelect;
    now: Date;
    futureOnly?: boolean;
  },
) {
  if (!input.enabled || !input.schedule.enabled) {
    await cancelDigestJobs(tx, input.userId, input.now, input.schedule.id);
    return;
  }

  const desiredSchedules: ReturnType<typeof getNextDigestSchedule>[] = [];
  let cursor = input.now;
  for (let attempt = 0; attempt < 4 && desiredSchedules.length < 2; attempt += 1) {
    const candidate = getNextDigestSchedule({
      now: cursor,
      localTime: input.schedule.localTime,
      timeZone: input.timeZone,
    });
    cursor = candidate.expiresAt;
    if (input.futureOnly && candidate.scheduledAt <= input.now) continue;
    if (input.schedule.onlyIfUnacknowledged) {
      const [acknowledgement] = await tx
        .select({ userId: todayDigestAcknowledgements.userId })
        .from(todayDigestAcknowledgements)
        .where(
          and(
            eq(todayDigestAcknowledgements.userId, input.userId),
            eq(todayDigestAcknowledgements.localDate, candidate.localDate),
          ),
        )
        .limit(1);
      if (acknowledgement) continue;
    }
    desiredSchedules.push(candidate);
  }

  const scheduleKeys = desiredSchedules.map((schedule) =>
    todayDigestScheduleKey(input.schedule.id, schedule.localDate),
  );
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
        eq(notificationJobs.sourceId, input.schedule.id),
        scheduleKeys.length > 0
          ? notInArray(notificationJobs.scheduleKey, scheduleKeys)
          : undefined,
        inArray(notificationJobs.status, [...RESCHEDULABLE_STATUSES]),
      ),
    );

  for (const schedule of desiredSchedules) {
    const scheduleKey = todayDigestScheduleKey(
      input.schedule.id,
      schedule.localDate,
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
      existing?.scheduledAt.getTime() === schedule.scheduledAt.getTime()
      && existing.expiresAt.getTime() === schedule.expiresAt.getTime()
      && existing.sourceId === input.schedule.id;
    if (unchanged && existing && existing.status !== "canceled") continue;

    const values = {
      kind: "today_digest" as const,
      sourceType: "today_digest",
      sourceId: input.schedule.id,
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
}

async function cancelDigestJobs(
  tx: NotificationTransaction,
  userId: string,
  now: Date,
  scheduleId?: string,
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
        eq(notificationJobs.kind, "today_digest"),
        scheduleId ? eq(notificationJobs.sourceId, scheduleId) : undefined,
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

async function lockNotificationUser(
  tx: NotificationTransaction,
  userId: string,
) {
  const [user] = await tx
    .select({ id: users.id, timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
    .for("update");
  if (!user) {
    throw new PublicHttpError(404, "USER_NOT_FOUND", "사용자를 찾을 수 없습니다.");
  }
  return user;
}

function getTodayDigestSchedulesInTransaction(
  tx: NotificationTransaction,
  userId: string,
) {
  return tx
    .select()
    .from(todayDigestSchedules)
    .where(eq(todayDigestSchedules.userId, userId))
    .orderBy(
      desc(todayDigestSchedules.enabled),
      asc(todayDigestSchedules.localTime),
      asc(todayDigestSchedules.id),
    );
}

function getDigestProjectionLocalTime(
  schedules: (typeof todayDigestSchedules.$inferSelect)[],
) {
  return [...schedules].sort((left, right) => {
    if (left.enabled !== right.enabled) return left.enabled ? -1 : 1;
    return left.localTime.localeCompare(right.localTime);
  })[0]?.localTime ?? DEFAULT_TODAY_DIGEST_LOCAL_TIME;
}

async function ensureTodayDigestPreferenceInTransaction(
  tx: NotificationTransaction,
  userId: string,
  now: Date,
) {
  await tx
    .insert(notificationPreferences)
    .values({
      userId,
      kind: "today_digest",
      enabled: true,
      localTime: DEFAULT_TODAY_DIGEST_LOCAL_TIME,
      leadMinutes: null,
      updatedAt: now,
    })
    .onConflictDoNothing();
}

async function syncDigestPreferenceProjectionInTransaction(
  tx: NotificationTransaction,
  userId: string,
  schedules: (typeof todayDigestSchedules.$inferSelect)[],
  now: Date,
) {
  const localTime = getDigestProjectionLocalTime(schedules);
  const [preference] = await tx
    .insert(notificationPreferences)
    .values({
      userId,
      kind: "today_digest",
      enabled: true,
      localTime,
      leadMinutes: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [notificationPreferences.userId, notificationPreferences.kind],
      set: { localTime, updatedAt: now },
    })
    .returning();
  return preference;
}

function scheduleNotFoundError() {
  return new PublicHttpError(
    404,
    "TODAY_DIGEST_SCHEDULE_NOT_FOUND",
    "Today 요약 시각을 찾을 수 없습니다.",
  );
}

function duplicateScheduleTimeError() {
  return new PublicHttpError(
    409,
    "TODAY_DIGEST_SCHEDULE_DUPLICATE",
    "같은 시각의 Today 요약이 이미 있습니다.",
  );
}

function getWorkerStatus(
  heartbeat: typeof workerHeartbeats.$inferSelect,
  now: Date,
) {
  if (
    !heartbeat.lastScanAt
    || now.getTime() > (heartbeat.nextScanAt?.getTime()
      ?? heartbeat.lastScanAt.getTime() + NOTIFICATION_RECOVERY_SCAN_INTERVAL_MS) + 2 * 60_000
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
