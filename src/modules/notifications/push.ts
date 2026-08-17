import "server-only";

import webPush from "web-push";
import { and, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  notificationDeliveries,
  notificationJobs,
  pushSubscriptions,
  tasks,
  timeBlocks,
  users,
} from "@/db/schema";
import { getDateKey } from "@/modules/tasks/domain";
import {
  ensureNotificationDefaultsAndSchedulesInTransaction,
  rebuildNotificationSchedulesInTransaction,
  withLegacyNotificationDispatchLock,
} from "@/modules/notifications/repository";

type PushMessage = { title: string; body: string; url: string; tag: string };

export async function savePushSubscription(
  userId: string,
  input: { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } },
  userAgent?: string | null,
) {
  const values = {
    userId,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    userAgent,
    expiresAt:
      input.expirationTime === null || input.expirationTime === undefined
        ? null
        : new Date(input.expirationTime),
    updatedAt: new Date(),
  };
  return getDb().transaction(async (tx) => {
    const [subscription] = await tx
      .insert(pushSubscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: [pushSubscriptions.userId, pushSubscriptions.endpoint],
        set: values,
      })
      .returning();
    await ensureNotificationDefaultsAndSchedulesInTransaction(tx, userId);
    return subscription;
  });
}

export async function removePushSubscription(userId: string, endpoint: string) {
  await getDb().transaction(async (tx) => {
    await tx
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
    await rebuildNotificationSchedulesInTransaction(tx, userId);
  });
}

export async function sendDueNotifications() {
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return [];
  webPush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:owner@example.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
  const dispatch = await withLegacyNotificationDispatchLock(
    sendDueNotificationsWithLegacyOwnership,
  );
  return dispatch.status === "executed" ? dispatch.value : dispatch;
}

async function sendDueNotificationsWithLegacyOwnership() {
  const userRows = await getDb().select({ id: users.id, timeZone: users.timeZone }).from(users);
  const results = [];
  for (const user of userRows) {
    const today = getDateKey(new Date(), user.timeZone);
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const [dueTasks, blocks] = await Promise.all([
      getDb()
        .select({ id: tasks.id, title: tasks.title, dueOn: tasks.dueOn })
        .from(tasks)
        .where(
          and(
            eq(tasks.userId, user.id),
            isNull(tasks.deletedAt),
            sql`${tasks.status} not in ('done', 'canceled')`,
            or(eq(tasks.dueOn, today), eq(tasks.plannedOn, today)),
          ),
        ),
      getDb()
        .select({ id: timeBlocks.id, startsAt: timeBlocks.startsAt, title: tasks.title })
        .from(timeBlocks)
        .innerJoin(tasks, eq(timeBlocks.taskId, tasks.id))
        .where(
          and(
            eq(timeBlocks.userId, user.id),
            gte(timeBlocks.startsAt, now),
            lt(timeBlocks.startsAt, tomorrow),
          ),
        ),
    ]);
    for (const task of dueTasks) {
      results.push(
        await deliverOnce(user.id, `task:${task.id}:${today}`, "task_due", {
          title: "오늘의 Life OS",
          body: task.title,
          url: "/today",
          tag: `task-${task.id}`,
        }),
      );
    }
    for (const block of blocks) {
      const time = new Intl.DateTimeFormat("ko-KR", {
        timeZone: user.timeZone,
        hour: "2-digit",
        minute: "2-digit",
      }).format(block.startsAt);
      const result = await deliverOnce(
        user.id,
        `block:${block.id}:${block.startsAt.toISOString()}`,
        "time_block",
        {
          title: `${time} 시간 블록`,
          body: block.title,
          url: "/calendar",
          tag: `time-block-${block.id}`,
        },
      );
      if (result.status === "sent") {
        await recordLegacyTimeBlockDelivery(user.id, block.id, block.startsAt);
      }
      results.push(result);
    }
  }
  return results;
}

async function recordLegacyTimeBlockDelivery(
  userId: string,
  timeBlockId: string,
  startsAt: Date,
) {
  const now = new Date();
  await getDb()
    .update(notificationJobs)
    .set({
      status: "sent",
      leaseToken: null,
      leaseExpiresAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
      completedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(notificationJobs.userId, userId),
        eq(notificationJobs.scheduleKey, `time-block:${timeBlockId}`),
        eq(notificationJobs.expiresAt, startsAt),
        or(
          inArray(notificationJobs.status, ["pending", "partial", "dead"]),
          and(
            eq(notificationJobs.status, "processing"),
            or(
              isNull(notificationJobs.leaseExpiresAt),
              lte(notificationJobs.leaseExpiresAt, now),
            ),
          ),
        ),
      ),
    );
}

async function deliverOnce(userId: string, dedupeKey: string, kind: string, message: PushMessage) {
  const inserted = await getDb()
    .insert(notificationDeliveries)
    .values({ userId, dedupeKey, kind })
    .onConflictDoNothing()
    .returning({ id: notificationDeliveries.id });
  if (inserted.length === 0) return { dedupeKey, status: "duplicate" };
  const subscriptions = await getDb()
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  let sent = 0;
  for (const subscription of subscriptions) {
    try {
      await webPush.sendNotification(
        {
          endpoint: subscription.endpoint,
          expirationTime: subscription.expiresAt?.getTime() ?? null,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        JSON.stringify(message),
        { timeout: 10_000 },
      );
      sent += 1;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id));
      }
    }
  }
  if (sent === 0) {
    await getDb().delete(notificationDeliveries).where(eq(notificationDeliveries.id, inserted[0].id));
  }
  return { dedupeKey, status: sent > 0 ? "sent" : "not-sent", subscriptions: sent };
}
