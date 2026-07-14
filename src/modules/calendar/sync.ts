import "server-only";

import { addMinutes } from "date-fns";
import { and, eq, inArray, isNull, lt, or } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  calendarSyncChannels,
  externalCalendars,
  externalEvents,
  timeBlocks,
} from "@/db/schema";
import { getServerEnv } from "@/lib/env";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { normalizeGoogleEvent } from "@/modules/calendar/normalization";
import { buildEventsListQuery, shouldResetExpiredSyncToken } from "@/modules/calendar/policy";
import type {
  GoogleCalendarEvent,
  GoogleCalendarListEntry,
  GoogleCalendarListResponse,
  GoogleEventsResponse,
} from "@/modules/calendar/types";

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

export async function syncCalendar(userId: string, calendarRecordId: string, forceFull = false) {
  const db = getDb();
  const [calendar] = await db
    .select()
    .from(externalCalendars)
    .where(
      and(eq(externalCalendars.id, calendarRecordId), eq(externalCalendars.userId, userId)),
    )
    .limit(1);

  if (!calendar) throw new Error("Calendar not found.");

  try {
    return await performCalendarSync(userId, calendar, forceFull);
  } catch (error) {
    if (shouldResetExpiredSyncToken(error) && !forceFull) {
      await clearCalendarMirror(calendar.id);
      return performCalendarSync(userId, { ...calendar, syncToken: null }, true);
    }

    const permissionLost =
      error instanceof GoogleCalendarApiError && [401, 403, 404].includes(error.status);
    await db
      .update(externalCalendars)
      .set({
        syncState: permissionLost ? "failed" : "pending",
        syncError: error instanceof Error ? error.message.slice(0, 500) : "Calendar sync failed",
        permissionLostAt: permissionLost ? new Date() : calendar.permissionLostAt,
        updatedAt: new Date(),
      })
      .where(eq(externalCalendars.id, calendar.id));
    throw error;
  }
}

async function performCalendarSync(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  forceFull: boolean,
) {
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
    for (const remote of events) {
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
        await tx
          .update(timeBlocks)
          .set({ externalEventId: event.id, syncState: "synced", syncError: null, updatedAt: new Date() })
          .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)));
      }
    }

    await tx
      .update(externalCalendars)
      .set({
        syncToken: nextSyncToken ?? calendar.syncToken,
        syncState: "synced",
        syncError: null,
        permissionLostAt: null,
        lastSyncedAt: new Date(),
        ...(forceFull ? { lastFullSyncAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(externalCalendars.id, calendar.id));
  });

  return { calendarId: calendar.id, mode: syncToken ? "incremental" : "full", upserted, deleted };
}

async function clearCalendarMirror(calendarId: string) {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .update(timeBlocks)
      .set({ externalEventId: null, syncState: "pending", updatedAt: new Date() })
      .where(
        inArray(
          timeBlocks.externalEventId,
          tx
            .select({ id: externalEvents.id })
            .from(externalEvents)
            .where(eq(externalEvents.externalCalendarId, calendarId)),
        ),
      );
    await tx.delete(externalEvents).where(eq(externalEvents.externalCalendarId, calendarId));
    await tx
      .update(externalCalendars)
      .set({ syncToken: null, syncState: "pending", updatedAt: new Date() })
      .where(eq(externalCalendars.id, calendarId));
  });
}

export async function reconcileStaleCalendars(userId: string, staleMinutes = 15) {
  const staleBefore = addMinutes(new Date(), -staleMinutes);
  const calendars = await getDb()
    .select({ id: externalCalendars.id })
    .from(externalCalendars)
    .where(
      and(
        eq(externalCalendars.userId, userId),
        eq(externalCalendars.isSelected, true),
        or(isNull(externalCalendars.lastSyncedAt), lt(externalCalendars.lastSyncedAt, staleBefore)),
      ),
    );

  const results = [];
  for (const calendar of calendars) {
    try {
      results.push(await syncCalendar(userId, calendar.id));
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
