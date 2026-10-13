import "server-only";

import { and, asc, eq, gt, inArray, isNull, lt, ne, or } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  calendarMutationQueue,
  externalCalendars,
  externalEvents,
  googleConnections,
  tasks,
  timeBlocks,
} from "@/db/schema";
import {
  GOOGLE_REAUTH_REQUIRED_MESSAGE,
  isGoogleReauthorizationFailureMessage,
} from "@/modules/auth/errors";
import { buildCalendarHealth } from "@/modules/calendar/health";
import { cancelTimeBlockReminderJobsInTransaction } from "@/modules/notifications/repository";

type CalendarRepositoryTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];
type CalendarReadDatabase = ReturnType<typeof getDb> | CalendarRepositoryTransaction;

export function listCalendars(
  userId: string,
  database: CalendarReadDatabase = getDb(),
) {
  return database
    .select({
      id: externalCalendars.id,
      name: externalCalendars.name,
      description: externalCalendars.description,
      kind: externalCalendars.kind,
      accessRole: externalCalendars.accessRole,
      color: externalCalendars.color,
      timeZone: externalCalendars.timeZone,
      isSelected: externalCalendars.isSelected,
      isPrimary: externalCalendars.isPrimary,
      syncState: externalCalendars.syncState,
      syncError: externalCalendars.syncError,
      lastSyncedAt: externalCalendars.lastSyncedAt,
      lastFullSyncAt: externalCalendars.lastFullSyncAt,
      permissionLostAt: externalCalendars.permissionLostAt,
    })
    .from(externalCalendars)
    .where(eq(externalCalendars.userId, userId))
    .orderBy(asc(externalCalendars.name));
}

export async function markGoogleCalendarAuthorizationLost(userId: string) {
  const now = new Date();
  return getDb()
    .update(externalCalendars)
    .set({
      syncState: "failed",
      syncError: GOOGLE_REAUTH_REQUIRED_MESSAGE,
      permissionLostAt: now,
      updatedAt: now,
    })
    .where(eq(externalCalendars.userId, userId))
    .returning({ id: externalCalendars.id });
}

export async function restoreGoogleCalendarAuthorization(userId: string) {
  const calendars = await getDb()
    .select({
      id: externalCalendars.id,
      syncError: externalCalendars.syncError,
    })
    .from(externalCalendars)
    .where(eq(externalCalendars.userId, userId));
  const calendarIds = calendars
    .filter((calendar) => isGoogleReauthorizationFailureMessage(calendar.syncError))
    .map((calendar) => calendar.id);

  if (calendarIds.length === 0) return [];
  return getDb()
    .update(externalCalendars)
    .set({
      syncState: "pending",
      syncError: null,
      permissionLostAt: null,
      updatedAt: new Date(),
    })
    .where(inArray(externalCalendars.id, calendarIds))
    .returning({ id: externalCalendars.id });
}

type CalendarRows = Awaited<ReturnType<typeof listCalendars>>;

export async function getCalendarHealth(
  userId: string,
  calendarsInput?: PromiseLike<CalendarRows>,
  database: CalendarReadDatabase = getDb(),
  serializeReads = false,
) {
  const calendarsPromise = calendarsInput ?? listCalendars(userId, database);
  const connectionsPromise = database
    .select({ userId: googleConnections.userId })
    .from(googleConnections)
    .where(eq(googleConnections.userId, userId))
    .limit(1);
  const failedMutationsPromise = database
    .select({ id: calendarMutationQueue.id })
    .from(calendarMutationQueue)
    .where(
      and(
        eq(calendarMutationQueue.userId, userId),
        inArray(calendarMutationQueue.status, ["failed", "conflict", "paused"]),
      ),
    )
    .limit(1);
  const [connections, calendars, failedMutations] = serializeReads
    ? [
        await connectionsPromise,
        await calendarsPromise,
        await failedMutationsPromise,
      ]
    : await Promise.all([
        connectionsPromise,
        calendarsPromise,
        failedMutationsPromise,
      ]);

  return buildCalendarHealth({
    googleConnected: connections.length > 0,
    failedMutationCount: failedMutations.length,
    calendars,
  });
}

export async function listCalendarEvents(
  userId: string,
  startsAt: Date,
  endsAt: Date,
  database: CalendarReadDatabase = getDb(),
) {
  const rows = await database
    .select({
      id: externalEvents.id,
      googleEventId: externalEvents.googleEventId,
      etag: externalEvents.etag,
      title: externalEvents.title,
      description: externalEvents.description,
      location: externalEvents.location,
      startsAt: externalEvents.startsAt,
      endsAt: externalEvents.endsAt,
      allDay: externalEvents.allDay,
      startDate: externalEvents.startDate,
      endDate: externalEvents.endDate,
      timeZone: externalEvents.timeZone,
      transparency: externalEvents.transparency,
      selfResponseStatus: externalEvents.selfResponseStatus,
      hangoutLink: externalEvents.hangoutLink,
      attendees: externalEvents.attendees,
      syncState: externalEvents.syncState,
      htmlLink: externalEvents.htmlLink,
      calendarId: externalCalendars.id,
      calendarName: externalCalendars.name,
      calendarKind: externalCalendars.kind,
      calendarColor: externalCalendars.color,
      calendarAccessRole: externalCalendars.accessRole,
      timeBlockId: timeBlocks.id,
      taskId: timeBlocks.taskId,
      timeBlockSyncState: timeBlocks.syncState,
      timeBlockSyncError: timeBlocks.syncError,
    })
    .from(externalEvents)
    .innerJoin(externalCalendars, eq(externalEvents.externalCalendarId, externalCalendars.id))
    .leftJoin(
      timeBlocks,
      and(
        eq(timeBlocks.externalEventId, externalEvents.id),
        eq(timeBlocks.userId, userId),
      ),
    )
    .where(
      and(
        eq(externalEvents.userId, userId),
        eq(externalCalendars.isSelected, true),
        isNull(externalEvents.deletedAt),
        lt(externalEvents.startsAt, endsAt),
        gt(externalEvents.endsAt, startsAt),
      ),
    )
    .orderBy(asc(externalEvents.startsAt));
  return rows.map((event) => ({
    ...event,
    busy:
      event.transparency !== "transparent" &&
      event.selfResponseStatus !== "declined",
    editable:
      (event.calendarAccessRole === "writer" || event.calendarAccessRole === "owner") &&
      (Boolean(event.etag) || Boolean(event.timeBlockId)),
  }));
}

export async function findSchedulingConflicts(
  userId: string,
  startsAt: Date,
  endsAt: Date,
) {
  return getDb()
    .select({
      id: externalEvents.id,
      title: externalEvents.title,
      startsAt: externalEvents.startsAt,
      endsAt: externalEvents.endsAt,
    })
    .from(externalEvents)
    .innerJoin(externalCalendars, eq(externalEvents.externalCalendarId, externalCalendars.id))
    .where(
      and(
        eq(externalEvents.userId, userId),
        eq(externalCalendars.kind, "family"),
        isNull(externalEvents.deletedAt),
        ne(externalEvents.transparency, "transparent"),
        or(
          isNull(externalEvents.selfResponseStatus),
          ne(externalEvents.selfResponseStatus, "declined"),
        ),
        lt(externalEvents.startsAt, endsAt),
        gt(externalEvents.endsAt, startsAt),
      ),
    );
}

export async function releaseTimeBlocksForEvents(eventIds: string[]) {
  if (eventIds.length === 0) return;
  await getDb().transaction(async (tx) => {
    const blocks = await tx
      .select({ id: timeBlocks.id, userId: timeBlocks.userId })
      .from(timeBlocks)
      .where(inArray(timeBlocks.externalEventId, eventIds));
    for (const userId of new Set(blocks.map((block) => block.userId))) {
      await cancelTimeBlockReminderJobsInTransaction(
        tx,
        userId,
        blocks.filter((block) => block.userId === userId).map((block) => block.id),
      );
    }
    await tx.delete(timeBlocks).where(inArray(timeBlocks.externalEventId, eventIds));
  });
}

export async function getOwnedCalendar(userId: string, id: string) {
  const [calendar] = await getDb()
    .select()
    .from(externalCalendars)
    .where(and(eq(externalCalendars.userId, userId), eq(externalCalendars.id, id)))
    .limit(1);
  return calendar;
}

export async function getLifeOsCalendar(userId: string) {
  const [calendar] = await getDb()
    .select()
    .from(externalCalendars)
    .where(and(eq(externalCalendars.userId, userId), eq(externalCalendars.kind, "life_os")))
    .limit(1);
  return calendar;
}

export async function getOwnedEvent(userId: string, id: string) {
  const [event] = await getDb()
    .select()
    .from(externalEvents)
    .where(and(eq(externalEvents.userId, userId), eq(externalEvents.id, id)))
    .limit(1);
  return event;
}

export async function getOwnedTimeBlock(userId: string, id: string) {
  const [timeBlock] = await getDb()
    .select({
      id: timeBlocks.id,
      userId: timeBlocks.userId,
      taskId: timeBlocks.taskId,
      taskTitle: tasks.title,
      taskNotes: tasks.notes,
      externalCalendarId: timeBlocks.externalCalendarId,
      externalEventId: timeBlocks.externalEventId,
      startsAt: timeBlocks.startsAt,
      endsAt: timeBlocks.endsAt,
      timeZone: timeBlocks.timeZone,
      syncState: timeBlocks.syncState,
      eventEtag: externalEvents.etag,
      eventSyncState: externalEvents.syncState,
      eventGoogleId: externalEvents.googleEventId,
    })
    .from(timeBlocks)
    .innerJoin(tasks, eq(timeBlocks.taskId, tasks.id))
    .leftJoin(externalEvents, eq(timeBlocks.externalEventId, externalEvents.id))
    .where(and(eq(timeBlocks.userId, userId), eq(timeBlocks.id, id)))
    .limit(1);
  return timeBlock;
}
