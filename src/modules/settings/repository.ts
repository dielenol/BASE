import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  calendarMutationQueue,
  calendarSyncChannels,
  externalCalendars,
  googleConnections,
  pushSubscriptions,
  users,
} from "@/db/schema";
import {
  getNotificationOverview,
  rescheduleTodayDigestForTimeZoneInTransaction,
} from "@/modules/notifications/repository";

export async function getSettingsDiagnostics(userId: string) {
  const [connection, selectedCalendarRows, channelRows, mutationRows, pushRows, notifications] = await Promise.all([
    getDb()
      .select({ userId: googleConnections.userId, expiresAt: googleConnections.expiresAt })
      .from(googleConnections)
      .where(eq(googleConnections.userId, userId))
      .limit(1),
    getDb()
      .select({ id: externalCalendars.id })
      .from(externalCalendars)
      .where(
        and(
          eq(externalCalendars.userId, userId),
          eq(externalCalendars.isSelected, true),
        ),
      ),
    getDb()
      .select({
        externalCalendarId: calendarSyncChannels.externalCalendarId,
        expiresAt: calendarSyncChannels.expiresAt,
      })
      .from(calendarSyncChannels)
      .where(and(eq(calendarSyncChannels.userId, userId), isNull(calendarSyncChannels.stoppedAt))),
    getDb()
      .select({
        status: calendarMutationQueue.status,
        lastError: calendarMutationQueue.lastError,
      })
      .from(calendarMutationQueue)
      .where(
        and(
          eq(calendarMutationQueue.userId, userId),
          inArray(calendarMutationQueue.status, ["pending", "processing", "failed", "conflict", "paused"]),
        ),
      ),
    getDb()
      .select({ lastUsedAt: pushSubscriptions.lastUsedAt })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId)),
    getNotificationOverview(userId),
  ]);
  const now = Date.now();
  const expiringBefore = Date.now() + 24 * 60 * 60_000;
  const calendarsWithActiveChannels = new Set(
    channelRows
      .filter((channel) => channel.expiresAt.getTime() > now)
      .map((channel) => channel.externalCalendarId),
  );
  return {
    googleConnected: connection.length > 0,
    googleTokenExpiresAt: connection[0]?.expiresAt ?? null,
    activeCalendarChannels: channelRows.filter(
      (channel) => channel.expiresAt.getTime() > now,
    ).length,
    selectedCalendars: selectedCalendarRows.length,
    missingCalendarChannels: selectedCalendarRows.filter(
      (calendar) => !calendarsWithActiveChannels.has(calendar.id),
    ).length,
    expiringCalendarChannels: channelRows.filter((channel) => channel.expiresAt.getTime() < expiringBefore).length,
    pendingCalendarMutations: mutationRows.filter((mutation) =>
      ["pending", "processing"].includes(mutation.status),
    ).length,
    failedCalendarMutations: mutationRows.filter((mutation) => ["failed", "conflict", "paused"].includes(mutation.status)).length,
    pushSubscriptions: pushRows.length,
    pushLastUsedAt: pushRows.reduce<Date | null>(
      (latest, subscription) =>
        subscription.lastUsedAt && (!latest || subscription.lastUsedAt > latest)
          ? subscription.lastUsedAt
          : latest,
      null,
    ),
    notificationWorkerStatus: notifications.diagnostics.worker?.status ?? "offline",
    notificationWorkerMode: notifications.diagnostics.worker?.mode ?? null,
    notificationDispatchOwner: notifications.diagnostics.dispatchOwner,
    overdueNotificationJobs: notifications.diagnostics.jobs.overdue,
    failedNotificationJobs:
      notifications.diagnostics.jobs.dead + notifications.diagnostics.jobs.partial,
  };
}

export async function updateUserTimeZone(
  userId: string,
  timeZone: string,
  now = new Date(),
) {
  return getDb().transaction(async (tx) => {
    const [user] = await tx
      .update(users)
      .set({ timeZone, updatedAt: now })
      .where(eq(users.id, userId))
      .returning({ id: users.id, timeZone: users.timeZone });
    if (user) {
      await rescheduleTodayDigestForTimeZoneInTransaction(
        tx,
        userId,
        timeZone,
        now,
      );
    }
    return user;
  });
}
