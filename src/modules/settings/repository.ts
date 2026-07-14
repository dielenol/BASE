import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  calendarMutationQueue,
  calendarSyncChannels,
  googleConnections,
  pushSubscriptions,
  users,
} from "@/db/schema";

export async function getSettingsDiagnostics(userId: string) {
  const [connection, channelRows, mutationRows, pushRows] = await Promise.all([
    getDb()
      .select({ userId: googleConnections.userId, expiresAt: googleConnections.expiresAt })
      .from(googleConnections)
      .where(eq(googleConnections.userId, userId))
      .limit(1),
    getDb()
      .select({ expiresAt: calendarSyncChannels.expiresAt })
      .from(calendarSyncChannels)
      .where(and(eq(calendarSyncChannels.userId, userId), isNull(calendarSyncChannels.stoppedAt))),
    getDb()
      .select({ lastError: calendarMutationQueue.lastError })
      .from(calendarMutationQueue)
      .where(and(eq(calendarMutationQueue.userId, userId), isNull(calendarMutationQueue.completedAt))),
    getDb()
      .select({ lastUsedAt: pushSubscriptions.lastUsedAt })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId)),
  ]);
  const expiringBefore = Date.now() + 24 * 60 * 60_000;
  return {
    googleConnected: connection.length > 0,
    googleTokenExpiresAt: connection[0]?.expiresAt ?? null,
    activeCalendarChannels: channelRows.length,
    expiringCalendarChannels: channelRows.filter((channel) => channel.expiresAt.getTime() < expiringBefore).length,
    pendingCalendarMutations: mutationRows.length,
    failedCalendarMutations: mutationRows.filter((mutation) => Boolean(mutation.lastError)).length,
    pushSubscriptions: pushRows.length,
    pushLastUsedAt: pushRows.reduce<Date | null>(
      (latest, subscription) =>
        subscription.lastUsedAt && (!latest || subscription.lastUsedAt > latest)
          ? subscription.lastUsedAt
          : latest,
      null,
    ),
  };
}

export async function updateUserTimeZone(userId: string, timeZone: string) {
  const [user] = await getDb()
    .update(users)
    .set({ timeZone, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id, timeZone: users.timeZone });
  return user;
}
