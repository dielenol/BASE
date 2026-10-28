import "server-only";

import { addMinutes } from "date-fns";
import { and, eq, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  calendarMutationQueue,
  calendarSyncChannels,
  externalCalendars,
  externalEvents,
  timeBlocks,
} from "@/db/schema";
import { getServerEnv } from "@/lib/env";
import { isGoogleReauthorizationRequiredError } from "@/modules/auth/errors";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { activeIntentStatuses } from "@/modules/calendar/intent-schema";
import { normalizeGoogleEvent } from "@/modules/calendar/normalization";
import { withCalendarOperationLease } from "@/modules/calendar/operation-lease";
import { buildEventsListQuery, shouldResetExpiredSyncToken } from "@/modules/calendar/policy";
import type {
  GoogleCalendarEvent,
  GoogleCalendarListEntry,
  GoogleCalendarListResponse,
  GoogleEventsResponse,
} from "@/modules/calendar/types";
import {
  cancelTimeBlockReminderJobsInTransaction,
  syncTimeBlockReminderJobInTransaction,
  type NotificationTransaction,
} from "@/modules/notifications/repository";

export async function discoverCalendars(userId: string) {
  const remoteCalendars: GoogleCalendarListEntry[] = [];
  let pageToken: string | undefined;

  do {
    const query = new URLSearchParams({ maxResults: "250", showHidden: "true" });
    if (pageToken) query.set("pageToken", pageToken);
    const page = await googleCalendarRequest<GoogleCalendarListResponse>(
      userId,
      `/users/me/calendarList?${query}`,
    );
    remoteCalendars.push(...(page.items ?? []).filter((calendar) => !calendar.deleted));
    pageToken = page.nextPageToken;
  } while (pageToken);

  const env = getServerEnv();
  let lifeOs = remoteCalendars.find((calendar) => calendar.summary === env.GOOGLE_CALENDAR_LIFE_OS_NAME);

  if (!lifeOs) {
    const created = await googleCalendarRequest<GoogleCalendarListEntry>(userId, "/calendars", {
      method: "POST",
      body: JSON.stringify({ summary: env.GOOGLE_CALENDAR_LIFE_OS_NAME, timeZone: env.APP_TIME_ZONE }),
    });
    lifeOs = { ...created, accessRole: "owner", selected: true };
    remoteCalendars.push(lifeOs);
  }

  const db = getDb();
  for (const remote of remoteCalendars) {
    const kind =
      remote.summary === env.GOOGLE_CALENDAR_FAMILY_NAME
        ? "family"
        : remote.id === lifeOs.id
          ? "life_os"
          : "visible";
    await db
      .insert(externalCalendars)
      .values({
        userId,
        googleCalendarId: remote.id,
        name: remote.summary,
        description: remote.description,
        kind,
        accessRole: remote.accessRole,
        color: remote.backgroundColor ?? (kind === "family" ? "#ec4899" : "#7c3aed"),
        timeZone: remote.timeZone ?? env.APP_TIME_ZONE,
        isSelected: kind !== "visible" ? true : Boolean(remote.selected),
        isPrimary: Boolean(remote.primary),
      })
      .onConflictDoUpdate({
        target: [externalCalendars.userId, externalCalendars.googleCalendarId],
        set: {
          name: remote.summary,
          description: remote.description,
          accessRole: remote.accessRole,
          color: remote.backgroundColor ?? (kind === "family" ? "#ec4899" : "#7c3aed"),
          timeZone: remote.timeZone ?? env.APP_TIME_ZONE,
          isPrimary: Boolean(remote.primary),
          updatedAt: new Date(),
        },
      });
  }

  return remoteCalendars;
}

const AUTOMATIC_SYNC_RETRY_MINUTES = 15;

function automaticSyncSkipReason(
  calendar: typeof externalCalendars.$inferSelect,
  staleBefore?: Date,
) {
  if (calendar.permissionLostAt) return "permission_lost" as const;
  // Failures already persist updatedAt with syncError. Keep that durable retry
  // boundary separate from lastSyncedAt, which must only describe successful syncs.
  // Metadata edits while the error remains can conservatively extend the wait.
  if (calendar.syncError !== null
    && calendar.updatedAt > addMinutes(new Date(), -AUTOMATIC_SYNC_RETRY_MINUTES)) {
    return "retry_cooldown" as const;
  }
  if (staleBefore && calendar.lastSyncedAt && calendar.lastSyncedAt >= staleBefore) return "fresh" as const;
}

export async function syncCalendar(
  userId: string,
  calendarRecordId: string,
  forceFull = false,
  options: { automatic?: boolean; staleBefore?: Date } = {},
) {
  const db = getDb();
  const [calendar] = await db
    .select()
    .from(externalCalendars)
    .where(
      and(eq(externalCalendars.id, calendarRecordId), eq(externalCalendars.userId, userId)),
    )
    .limit(1);

  if (!calendar) throw new Error("Calendar not found.");

  if (options.automatic || options.staleBefore) {
    const reason = automaticSyncSkipReason(calendar, options.staleBefore);
    if (reason) return { calendarId: calendar.id, skipped: true as const, reason };
  }

  const lease = await withCalendarOperationLease(calendar, async (lockedCalendar) => {
    // Another request may have finished after the initial read. The lease returns
    // the current persisted row, so recheck before making another Google request.
    if (options.automatic || options.staleBefore) {
      const reason = automaticSyncSkipReason(lockedCalendar, options.staleBefore);
      if (reason) return { calendarId: lockedCalendar.id, skipped: true as const, reason };
    }
    try {
      try {
        return await performCalendarSync(userId, lockedCalendar, forceFull);
      } catch (error) {
        if (shouldResetExpiredSyncToken(error) && !forceFull) {
          return await performCalendarSync(
            userId,
            { ...lockedCalendar, syncToken: null },
            true,
          );
        }
        throw error;
      }
    } catch (error) {
      const permissionLost =
        isGoogleReauthorizationRequiredError(error)
        || (error instanceof GoogleCalendarApiError && [401, 403, 404].includes(error.status));
      await db
        .update(externalCalendars)
        .set({
          syncState: permissionLost ? "failed" : "pending",
          syncError: error instanceof Error ? error.message.slice(0, 500) : "Calendar sync failed",
          permissionLostAt: permissionLost ? new Date() : lockedCalendar.permissionLostAt,
          updatedAt: new Date(),
        })
        .where(and(
          eq(externalCalendars.id, lockedCalendar.id),
          eq(externalCalendars.operationLeaseToken, lockedCalendar.operationLeaseToken!),
          sql`${externalCalendars.operationLeaseUntil} > now()`,
        ));
      throw error;
    }
  });

  if (!lease.acquired) {
    return { calendarId: calendar.id, skipped: true as const, reason: "busy" as const };
  }

  return lease.value;
}

async function performCalendarSync(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  forceFull: boolean,
) {
  const snapshotStartedAt = new Date();
  const events: GoogleCalendarEvent[] = [];
  let pageToken: string | undefined;
  let nextSyncToken: string | undefined;
  const syncToken = forceFull ? undefined : (calendar.syncToken ?? undefined);

  do {
    const query = buildEventsListQuery({ syncToken, pageToken });

    const page = await googleCalendarRequest<GoogleEventsResponse>(
      userId,
      `${calendarPath(calendar.googleCalendarId, "/events")}?${query}`,
    );
    events.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
    nextSyncToken = page.nextSyncToken ?? nextSyncToken;
  } while (pageToken);

  const db = getDb();
  let upserted = 0;
  let deleted = 0;

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`calendar-intents:${calendar.id}`}, 0))`);
    const [currentCalendar] = await tx.select({ token: externalCalendars.operationLeaseToken, until: externalCalendars.operationLeaseUntil }).from(externalCalendars).where(eq(externalCalendars.id, calendar.id)).for("update");
    if (currentCalendar?.token !== calendar.operationLeaseToken || !currentCalendar.until || currentCalendar.until <= new Date()) throw new Error("Calendar lease expired during sync.");
    const protectedRows = await tx.select({ id: externalEvents.id, googleEventId: externalEvents.googleEventId }).from(externalEvents)
      .leftJoin(calendarMutationQueue, and(eq(calendarMutationQueue.externalEventId, externalEvents.id), inArray(calendarMutationQueue.status, activeIntentStatuses)))
      .where(and(eq(externalEvents.userId, userId), eq(externalEvents.externalCalendarId, calendar.id), or(isNotNull(calendarMutationQueue.id), eq(externalEvents.recoveryRequired, true))));
    const protectedIds = new Set(protectedRows.map((row) => row.id));
    const protectedGoogleIds = new Map(protectedRows.map((row) => [row.googleEventId, row.id]));
    for (const remote of events) {
      const protectedId = protectedGoogleIds.get(remote.id);
      if (protectedId) {
        await tx.update(externalEvents).set({ remoteSnapshot: remote, lastSyncedAt: new Date() }).where(eq(externalEvents.id, protectedId));
        continue;
      }
      if (remote.status === "cancelled") {
        const localRows = await tx
          .update(externalEvents)
          .set({
            googleStatus: "cancelled",
            syncState: "deleted",
            deletedAt: new Date(),
            lastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(externalEvents.externalCalendarId, calendar.id),
              eq(externalEvents.googleEventId, remote.id),
            ),
          )
          .returning({ id: externalEvents.id });
        if (localRows.length > 0) {
          await cancelTimeBlocksForExternalEvents(
            tx,
            userId,
            localRows.map((row) => row.id),
          );
          await tx.delete(timeBlocks).where(inArray(timeBlocks.externalEventId, localRows.map((row) => row.id)));
          deleted += localRows.length;
        }
        continue;
      }

      const normalized = normalizeGoogleEvent(remote, calendar.timeZone);
      if (!normalized) continue;
      const [event] = await tx
        .insert(externalEvents)
        .values({
          userId,
          externalCalendarId: calendar.id,
          ...normalized,
        })
        .onConflictDoUpdate({
          target: [externalEvents.externalCalendarId, externalEvents.googleEventId],
          set: normalized,
        })
        .returning({ id: externalEvents.id });
      upserted += 1;

      const timeBlockId = remote.extendedProperties?.private?.lifeOsTimeBlockId;
      if (timeBlockId) {
        const [block] = await tx
          .update(timeBlocks)
          .set({
            externalEventId: event.id,
            startsAt: normalized.startsAt,
            endsAt: normalized.endsAt,
            timeZone: normalized.timeZone,
            syncState: "synced",
            syncError: null,
            updatedAt: new Date(),
          })
          .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)))
          .returning({
            id: timeBlocks.id,
            userId: timeBlocks.userId,
            startsAt: timeBlocks.startsAt,
          });
        if (block) await syncTimeBlockReminderJobInTransaction(tx, block);
      }
    }

    if (!syncToken) {
      const protectedEventIds = [...protectedIds];
      const staleRows = await tx
        .select({ id: externalEvents.id })
        .from(externalEvents)
        .where(
          and(
            eq(externalEvents.externalCalendarId, calendar.id),
            isNull(externalEvents.deletedAt),
            lt(externalEvents.lastSyncedAt, snapshotStartedAt),
            protectedEventIds.length > 0
              ? notInArray(externalEvents.id, protectedEventIds)
              : undefined,
          ),
        );

      if (staleRows.length > 0) {
        const staleEventIds = staleRows.map((row) => row.id);
        await cancelTimeBlocksForExternalEvents(tx, userId, staleEventIds);
        await tx.delete(timeBlocks).where(inArray(timeBlocks.externalEventId, staleEventIds));
        await tx
          .update(externalEvents)
          .set({
            syncState: "deleted",
            syncError: null,
            deletedAt: new Date(),
            lastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(inArray(externalEvents.id, staleEventIds));
        deleted += staleRows.length;
      }
    }

    await tx
      .update(externalCalendars)
      .set({
        syncToken: forceFull ? (nextSyncToken ?? null) : (nextSyncToken ?? calendar.syncToken),
        syncState: "synced",
        syncError: null,
        permissionLostAt: null,
        lastSyncedAt: new Date(),
        ...(!syncToken ? { lastFullSyncAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(externalCalendars.id, calendar.id));
  });

  return { calendarId: calendar.id, mode: syncToken ? "incremental" : "full", upserted, deleted };
}

async function cancelTimeBlocksForExternalEvents(
  tx: NotificationTransaction,
  userId: string,
  externalEventIds: string[],
) {
  if (externalEventIds.length === 0) return;
  const blocks = await tx
    .select({ id: timeBlocks.id })
    .from(timeBlocks)
    .where(
      and(
        eq(timeBlocks.userId, userId),
        inArray(timeBlocks.externalEventId, externalEventIds),
      ),
    );
  await cancelTimeBlockReminderJobsInTransaction(
    tx,
    userId,
    blocks.map((block) => block.id),
  );
}

export async function reconcileStaleCalendars(userId: string, staleMinutes = 15) {
  const staleBefore = addMinutes(new Date(), -staleMinutes);
  const retryBefore = addMinutes(new Date(), -AUTOMATIC_SYNC_RETRY_MINUTES);
  const calendars = await getDb()
    .select({ id: externalCalendars.id })
    .from(externalCalendars)
    .where(
      and(
        eq(externalCalendars.userId, userId),
        eq(externalCalendars.isSelected, true),
        isNull(externalCalendars.permissionLostAt),
        or(isNull(externalCalendars.syncError), lte(externalCalendars.updatedAt, retryBefore)),
        or(isNull(externalCalendars.lastSyncedAt), lt(externalCalendars.lastSyncedAt, staleBefore)),
      ),
    );

  const results = [];
  for (const calendar of calendars) {
    try {
      results.push(await syncCalendar(userId, calendar.id, false, { staleBefore }));
    } catch {
      results.push({ calendarId: calendar.id, error: true });
    }
  }
  return results;
}

export async function reconcileAllCalendars() {
  const rows = await getDb()
    .select({ userId: externalCalendars.userId })
    .from(externalCalendars)
    .where(eq(externalCalendars.isSelected, true))
    .groupBy(externalCalendars.userId);
  const results = [];
  for (const row of rows) results.push(...(await reconcileStaleCalendars(row.userId, 0)));
  return results;
}

export async function findActiveChannel(channelId: string, resourceId: string) {
  const [channel] = await getDb()
    .select()
    .from(calendarSyncChannels)
    .where(
      and(
        eq(calendarSyncChannels.channelId, channelId),
        eq(calendarSyncChannels.resourceId, resourceId),
        isNull(calendarSyncChannels.stoppedAt),
      ),
    )
    .limit(1);
  return channel;
}
