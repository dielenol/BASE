import "server-only";
import { randomUUID } from "node:crypto";
import { addMinutes } from "date-fns";
import { and, asc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { calendarMutationQueue, externalCalendars, externalEvents, tasks, timeBlocks } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { activeIntentStatuses, intentPayloadSchema, rollbackBlockSchema } from "@/modules/calendar/intent-schema";
import { normalizeGoogleEvent, toGoogleEventBody } from "@/modules/calendar/normalization";
import { withCalendarOperationLease } from "@/modules/calendar/operation-lease";
import { isEtagConflict, isRetryableCalendarError } from "@/modules/calendar/policy";
import { findSchedulingConflicts, getLifeOsCalendar, getOwnedCalendar, getOwnedEvent, getOwnedTimeBlock } from "@/modules/calendar/repository";
import type { CalendarEventInput, GoogleCalendarEvent } from "@/modules/calendar/types";
import { cancelTimeBlockReminderJobsInTransaction, syncTimeBlockReminderJobInTransaction } from "@/modules/notifications/repository";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Calendar = typeof externalCalendars.$inferSelect;
type Event = typeof externalEvents.$inferSelect;
type Intent = typeof calendarMutationQueue.$inferSelect;
type Operation = "create_event" | "update_event" | "delete_event";

export async function lockCalendarIntents(tx: Tx, calendarId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`calendar-intents:${calendarId}`}, 0))`);
}
function writable(calendar: Calendar) {
  if (!["writer", "owner"].includes(calendar.accessRole)) throw new PublicHttpError(403, "CALENDAR_READ_ONLY", "이 캘린더에는 일정을 쓸 수 없습니다.");
}
function busy() { return new PublicHttpError(409, "CALENDAR_BUSY", "일정을 처리 중입니다. 잠시 후 다시 시도하세요."); }
function recoveryRequired() { return new PublicHttpError(409, "CALENDAR_RECOVERY_REQUIRED", "복구함에서 대기 중인 변경을 먼저 확인하세요."); }

function eventSnapshot(event: Event): GoogleCalendarEvent {
  return { id: event.googleEventId, etag: event.etag ?? undefined, summary: event.title,
    description: event.description ?? undefined, location: event.location ?? undefined,
    start: event.allDay && event.startDate ? { date: event.startDate } : { dateTime: event.startsAt.toISOString(), timeZone: event.timeZone },
    end: event.allDay && event.endDate ? { date: event.endDate } : { dateTime: event.endsAt.toISOString(), timeZone: event.timeZone },
    status: event.deletedAt ? "cancelled" : "confirmed" };
}

async function removeEvent(tx: Tx, userId: string, eventId: string) {
  const blocks = await tx.select({ id: timeBlocks.id }).from(timeBlocks).where(and(eq(timeBlocks.userId, userId), eq(timeBlocks.externalEventId, eventId)));
  await cancelTimeBlockReminderJobsInTransaction(tx, userId, blocks.map((row) => row.id));
  await tx.delete(timeBlocks).where(and(eq(timeBlocks.userId, userId), eq(timeBlocks.externalEventId, eventId)));
  await tx.update(externalEvents).set({ syncState: "deleted", deletedAt: new Date(), recoveryRequired: false, updatedAt: new Date() }).where(and(eq(externalEvents.userId, userId), eq(externalEvents.id, eventId)));
}

/** Store the desired event, block and durable intent in the caller's transaction. */
export async function enqueueCalendarIntent(tx: Tx, userId: string, calendar: Calendar, operation: Operation, input: CalendarEventInput | null, eventId?: string, expectedEtag?: string) {
  writable(calendar);
  await lockCalendarIntents(tx, calendar.id);
  let event: Event | undefined;
  if (eventId) {
    [event] = await tx.select().from(externalEvents).where(and(eq(externalEvents.id, eventId), eq(externalEvents.userId, userId), eq(externalEvents.externalCalendarId, calendar.id))).for("update");
    if (!event) throw new PublicHttpError(404, "EVENT_NOT_FOUND", "일정을 찾을 수 없습니다.");
    if (event.recoveryRequired) throw recoveryRequired();
  }
  const existing = event ? await tx.select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.userId, userId), eq(calendarMutationQueue.externalEventId, event.id), inArray(calendarMutationQueue.status, activeIntentStatuses))).orderBy(asc(calendarMutationQueue.createdAt)).for("update") : [];
  if (existing.some((item) => item.status === "processing")) throw busy();
  if (existing.some((item) => item.status !== "pending") || existing.length > 1) throw recoveryRequired();
  const previous = existing[0];
  if (previous?.operation === "delete_event") throw recoveryRequired();
  if (operation === "delete_event" && previous?.operation === "create_event") throw recoveryRequired();
  const now = new Date();
  let payload: Record<string, unknown> = {};
  let rollbackBlocks: Array<Record<string, unknown>> | null = previous?.rollbackBlocks ?? null;
  if (input) {
    const parsed = intentPayloadSchema.parse({ ...input, googleEventId: event?.googleEventId ?? input.googleEventId ?? randomUUID().replaceAll("-", "") });
    payload = parsed;
    const normalized = normalizeGoogleEvent({ ...toGoogleEventBody(parsed), description: parsed.description ?? undefined, location: parsed.location ?? undefined, id: parsed.googleEventId! }, calendar.timeZone);
    if (!normalized) throw new PublicHttpError(400, "INVALID_EVENT", "일정 시간을 확인하세요.");
    if (event) {
      [event] = await tx.update(externalEvents).set({ ...normalized, etag: event.etag, remoteSnapshot: event.remoteSnapshot ?? eventSnapshot(event), syncState: "pending", syncError: null })
        .where(eq(externalEvents.id, event.id)).returning();
    } else {
      [event] = await tx.insert(externalEvents).values({ userId, externalCalendarId: calendar.id, ...normalized, syncState: "pending" }).returning();
    }
    const blockId = parsed.extendedProperties?.private?.lifeOsTimeBlockId;
    const blocks = await tx.update(timeBlocks).set({ externalEventId: event.id, externalCalendarId: calendar.id, startsAt: normalized.startsAt, endsAt: normalized.endsAt, timeZone: normalized.timeZone, syncState: "pending", syncError: null, updatedAt: now })
      .where(and(eq(timeBlocks.userId, userId), blockId ? eq(timeBlocks.id, blockId) : eq(timeBlocks.externalEventId, event.id)))
      .returning({ id: timeBlocks.id, userId: timeBlocks.userId, startsAt: timeBlocks.startsAt });
    for (const block of blocks) await syncTimeBlockReminderJobInTransaction(tx, block);
  } else if (event) {
    const blocks = await tx.select().from(timeBlocks).where(and(eq(timeBlocks.userId, userId), eq(timeBlocks.externalEventId, event.id)));
    rollbackBlocks = JSON.parse(JSON.stringify(blocks.map((block) => rollbackBlockSchema.parse(block))));
    await tx.update(externalEvents).set({ remoteSnapshot: event.remoteSnapshot ?? eventSnapshot(event) }).where(eq(externalEvents.id, event.id));
    await removeEvent(tx, userId, event.id);
  }
  if (!event) throw new Error("Calendar intent has no local event.");
  const values = { userId, externalCalendarId: calendar.id, externalEventId: event.id,
    operation: previous?.operation === "create_event" ? "create_event" : operation,
    payload, expectedEtag: previous?.expectedEtag ?? expectedEtag ?? null, rollbackBlocks,
    status: "pending", availableAt: now, lastError: null, updatedAt: now };
  const [intent] = previous
    ? await tx.update(calendarMutationQueue).set(values).where(eq(calendarMutationQueue.id, previous.id)).returning()
    : await tx.insert(calendarMutationQueue).values(values).returning();
  return { intent, event, coalesced: Boolean(previous) };
}

async function dispatch(userId: string, queued: Awaited<ReturnType<typeof enqueueCalendarIntent>>) {
  if (!queued.coalesced) await processCalendarMutationQueue(1, userId, queued.intent.id);
  const [intent] = await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.intent.id));
  const event = await getOwnedEvent(userId, queued.event.id) ?? queued.event;
  if (intent?.status === "conflict") throw new PublicHttpError(409, "ETAG_CONFLICT", "다른 기기에서 일정이 변경됐습니다. 복구함에서 변경 내용을 확인하세요.");
  return { queued: intent?.status !== "succeeded", queueId: queued.intent.id, event };
}

export async function createCalendarEvent(userId: string, calendarRecordId: string, input: CalendarEventInput) {
  const calendar = await getOwnedCalendar(userId, calendarRecordId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  return dispatch(userId, await getDb().transaction((tx) => enqueueCalendarIntent(tx, userId, calendar, "create_event", input)));
}
export async function updateCalendarEvent(userId: string, eventId: string, input: CalendarEventInput & { expectedEtag: string }) {
  const event = await getOwnedEvent(userId, eventId);
  if (!event) throw new PublicHttpError(404, "EVENT_NOT_FOUND", "일정을 찾을 수 없습니다.");
  const calendar = await getOwnedCalendar(userId, event.externalCalendarId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  return dispatch(userId, await getDb().transaction((tx) => enqueueCalendarIntent(tx, userId, calendar, "update_event", input, event.id, input.expectedEtag)));
}
export async function deleteCalendarEvent(userId: string, eventId: string, expectedEtag: string) {
  const event = await getOwnedEvent(userId, eventId);
  if (!event) throw new PublicHttpError(404, "EVENT_NOT_FOUND", "일정을 찾을 수 없습니다.");
  const calendar = await getOwnedCalendar(userId, event.externalCalendarId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  return dispatch(userId, await getDb().transaction((tx) => enqueueCalendarIntent(tx, userId, calendar, "delete_event", null, event.id, expectedEtag)));
}

export async function enqueueTimeBlockInTransaction(tx: Tx, userId: string, calendar: Calendar, input: { taskId: string; startsAt: Date; endsAt: Date; timeZone: string }) {
  await lockCalendarIntents(tx, calendar.id);
  const [task] = await tx.select().from(tasks).where(and(eq(tasks.id, input.taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt))).for("update");
  if (!task) throw new PublicHttpError(404, "TASK_NOT_FOUND", "작업을 찾을 수 없습니다.");
  const [block] = await tx.insert(timeBlocks).values({ userId, taskId: task.id, externalCalendarId: calendar.id, startsAt: input.startsAt, endsAt: input.endsAt, timeZone: input.timeZone }).returning();
  const queued = await enqueueCalendarIntent(tx, userId, calendar, "create_event", {
    summary: `🎯 ${task.title}`, description: task.notes, startsAt: input.startsAt.toISOString(), endsAt: input.endsAt.toISOString(), timeZone: input.timeZone,
    extendedProperties: { private: { lifeOsTaskId: task.id, lifeOsTimeBlockId: block.id } },
  });
  return { ...queued, timeBlockId: block.id };
}
export async function createTimeBlock(userId: string, input: { taskId: string; startsAt: Date; endsAt: Date; timeZone: string; force: boolean }) {
  const calendar = await getLifeOsCalendar(userId);
  if (!calendar) throw new PublicHttpError(409, "LIFE_OS_CALENDAR_MISSING", "Settings에서 Google Calendar를 먼저 연결하세요.");
  const conflicts = await findSchedulingConflicts(userId, input.startsAt, input.endsAt);
  if (conflicts.length && !input.force) throw new PublicHttpError(409, "FAMILY_SCHEDULE_CONFLICT", "가족 일정과 시간이 겹칩니다. 확인 후 강제로 배치할 수 있습니다.", conflicts);
  const queued = await getDb().transaction((tx) => enqueueTimeBlockInTransaction(tx, userId, calendar, input));
  return { ...await dispatch(userId, queued), conflicts, timeBlockId: queued.timeBlockId };
}
export async function updateTimeBlock(userId: string, timeBlockId: string, input: { startsAt: Date; endsAt: Date; timeZone: string; force: boolean }) {
  const block = await getOwnedTimeBlock(userId, timeBlockId);
  if (!block) throw new PublicHttpError(404, "TIME_BLOCK_NOT_FOUND", "시간 블록을 찾을 수 없습니다.");
  if (!block.externalEventId) throw recoveryRequired();
  const conflicts = await findSchedulingConflicts(userId, input.startsAt, input.endsAt);
  if (conflicts.length && !input.force) throw new PublicHttpError(409, "FAMILY_SCHEDULE_CONFLICT", "가족 일정과 시간이 겹칩니다.", conflicts);
  const result = await updateCalendarEvent(userId, block.externalEventId, {
    summary: `🎯 ${block.taskTitle}`, description: block.taskNotes, startsAt: input.startsAt.toISOString(), endsAt: input.endsAt.toISOString(), timeZone: input.timeZone,
    expectedEtag: block.eventEtag ?? "pending", extendedProperties: { private: { lifeOsTaskId: block.taskId, lifeOsTimeBlockId: block.id } },
  });
  return { ...result, conflicts, timeBlockId: block.id };
}
export async function deleteTimeBlock(userId: string, timeBlockId: string) {
  const block = await getOwnedTimeBlock(userId, timeBlockId);
  if (!block) throw new PublicHttpError(404, "TIME_BLOCK_NOT_FOUND", "시간 블록을 찾을 수 없습니다.");
  if (block.externalEventId && !block.eventEtag) {
    const [intent] = await getDb().select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.userId, userId), eq(calendarMutationQueue.externalEventId, block.externalEventId), inArray(calendarMutationQueue.status, activeIntentStatuses)));
    if (!intent) throw recoveryRequired();
    await resolveCalendarIntent(userId, intent.id, { action: "cancel" });
    return { queued: false, canceledPendingCreate: true };
  }
  if (block.externalEventId && block.eventEtag) return deleteCalendarEvent(userId, block.externalEventId, block.eventEtag);
  throw recoveryRequired();
}

async function persistRemote(tx: Tx, userId: string, calendar: Calendar, remote: GoogleCalendarEvent, eventId?: string) {
  const normalized = normalizeGoogleEvent(remote, calendar.timeZone);
  if (!normalized) throw new Error("Google returned an event without a valid time range.");
  const [event] = await tx.insert(externalEvents).values({ userId, externalCalendarId: calendar.id, ...normalized })
    .onConflictDoUpdate({ target: [externalEvents.externalCalendarId, externalEvents.googleEventId], set: { ...normalized, remoteSnapshot: null, recoveryRequired: false } }).returning();
  const remoteBlockId = remote.extendedProperties?.private?.lifeOsTimeBlockId;
  const blocks = await tx.update(timeBlocks).set({ externalEventId: event.id, externalCalendarId: calendar.id, startsAt: normalized.startsAt, endsAt: normalized.endsAt, timeZone: normalized.timeZone, syncState: "synced", syncError: null, updatedAt: new Date() })
    .where(and(eq(timeBlocks.userId, userId), or(eq(timeBlocks.externalEventId, eventId ?? event.id), remoteBlockId ? eq(timeBlocks.id, remoteBlockId) : undefined)))
    .returning({ id: timeBlocks.id, userId: timeBlocks.userId, startsAt: timeBlocks.startsAt });
  for (const block of blocks) await syncTimeBlockReminderJobInTransaction(tx, block);
  return event;
}
function claimCondition(item: Intent) { return and(eq(calendarMutationQueue.id, item.id), eq(calendarMutationQueue.status, "processing"), eq(calendarMutationQueue.processingToken, item.processingToken!)); }
async function leaseCurrent(tx: Tx, calendar: Calendar) {
  const [lease] = await tx.select({ token: externalCalendars.operationLeaseToken, until: externalCalendars.operationLeaseUntil }).from(externalCalendars).where(eq(externalCalendars.id, calendar.id)).for("update");
  return Boolean(lease?.token === calendar.operationLeaseToken && lease?.until && lease.until > new Date());
}
async function claimCurrent(tx: Tx, item: Intent, calendar: Calendar) {
  await lockCalendarIntents(tx, calendar.id);
  if (!await leaseCurrent(tx, calendar)) return false;
  const [current] = await tx.select().from(calendarMutationQueue).where(claimCondition(item)).for("update");
  return Boolean(current);
}
function matchesDesiredEvent(remote: GoogleCalendarEvent, input: CalendarEventInput, fallbackTimeZone: string) {
  const actual = normalizeGoogleEvent(remote, fallbackTimeZone);
  const desired = normalizeGoogleEvent({ ...toGoogleEventBody(input), description: input.description ?? undefined, location: input.location ?? undefined, id: remote.id }, fallbackTimeZone);
  return Boolean(actual && desired && remote.status !== "cancelled"
    && actual.title === desired.title && actual.description === desired.description && actual.location === desired.location
    && actual.startsAt.getTime() === desired.startsAt.getTime() && actual.endsAt.getTime() === desired.endsAt.getTime() && actual.allDay === desired.allDay
    && Object.entries(input.extendedProperties?.private ?? {}).every(([key, value]) => remote.extendedProperties?.private?.[key] === value));
}

export async function processCalendarMutationQueue(limit = 25, userId?: string, intentId?: string) {
  const now = new Date();
  const db = getDb();
  const eligible = and(userId ? eq(calendarMutationQueue.userId, userId) : undefined, intentId ? eq(calendarMutationQueue.id, intentId) : undefined,
    or(and(eq(calendarMutationQueue.status, "pending"), lte(calendarMutationQueue.availableAt, sql`now()`)), and(eq(calendarMutationQueue.status, "processing"), lt(calendarMutationQueue.processingStartedAt, sql`now() - interval '15 minutes'`))));
  const [candidate] = await db.select({ id: calendarMutationQueue.id }).from(calendarMutationQueue).where(eligible).limit(1);
  if (!candidate) return [];

  // This read only skips empty transactions. Recheck eligibility under the
  // existing row locks because another processor may claim the candidate first.
  const queued = await db.transaction(async (tx) => {
    const rows = await tx.select().from(calendarMutationQueue).where(eligible)
      .orderBy(asc(calendarMutationQueue.createdAt)).limit(limit).for("update", { skipLocked: true });
    const claimed: Intent[] = [];
    for (const row of rows) {
      const [item] = await tx.update(calendarMutationQueue).set({ status: "processing", processingToken: randomUUID(), processingStartedAt: now, completedAt: null, updatedAt: now }).where(eq(calendarMutationQueue.id, row.id)).returning();
      claimed.push(item);
    }
    return claimed;
  });
  const results: Array<{ id: string; status: string }> = [];
  for (const item of queued) {
    try {
      const calendar = await getOwnedCalendar(item.userId, item.externalCalendarId);
      if (!calendar) throw new Error("Calendar no longer exists.");
      writable(calendar);
      const lease = await withCalendarOperationLease(calendar, async (locked) => {
        // A claim can be replaced while calendar lookup or lease acquisition is
        // waiting. Fence the outbound write as well as its eventual local result.
        if (!await getDb().transaction((tx) => claimCurrent(tx, item, locked))) return false;
        if (!["create_event", "update_event", "delete_event"].includes(item.operation)) throw new Error("Unsupported calendar operation.");
        const event = item.externalEventId ? await getOwnedEvent(item.userId, item.externalEventId) : undefined;
        if (!event && item.operation !== "create_event") throw new Error("Queued event no longer exists.");
        let remote: GoogleCalendarEvent | undefined;
        if (item.operation === "create_event") {
          const input = intentPayloadSchema.parse(item.payload);
          if (!input.googleEventId) throw new Error("Stable Google event ID is required.");
          try { remote = await googleCalendarRequest<GoogleCalendarEvent>(item.userId, calendarPath(locked.googleCalendarId, "/events"), { method: "POST", body: JSON.stringify(toGoogleEventBody(input)) }); }
          catch (error) {
            if (!(error instanceof GoogleCalendarApiError) || error.status !== 409) throw error;
            remote = await googleCalendarRequest<GoogleCalendarEvent>(item.userId, calendarPath(locked.googleCalendarId, `/events/${encodeURIComponent(input.googleEventId)}`));
            if (!matchesDesiredEvent(remote, input, locked.timeZone)) throw new GoogleCalendarApiError(412, "생성된 원격 일정과 현재 변경 내용이 다릅니다. 복구함에서 비교하세요.");
          }
        } else {
          if (!item.expectedEtag) throw new Error("Expected ETag is required.");
          const path = calendarPath(locked.googleCalendarId, `/events/${encodeURIComponent(event!.googleEventId)}`);
          if (item.operation === "update_event") remote = await googleCalendarRequest<GoogleCalendarEvent>(item.userId, path, { method: "PATCH", headers: { "If-Match": item.expectedEtag }, body: JSON.stringify(toGoogleEventBody(intentPayloadSchema.parse(item.payload))) });
          else {
            try { await googleCalendarRequest<void>(item.userId, path, { method: "DELETE", headers: { "If-Match": item.expectedEtag } }); }
            catch (error) { if (!(error instanceof GoogleCalendarApiError) || ![404, 410].includes(error.status)) throw error; }
          }
        }
        return getDb().transaction(async (tx) => {
          if (!await claimCurrent(tx, item, locked)) return false;
          if (remote) await persistRemote(tx, item.userId, locked, remote, item.externalEventId ?? undefined);
          else if (item.externalEventId) await removeEvent(tx, item.userId, item.externalEventId);
          await tx.update(calendarMutationQueue).set({ status: "succeeded", processingToken: null, processingStartedAt: null, completedAt: new Date(), lastError: null, updatedAt: new Date() }).where(claimCondition(item));
          return true;
        });
      });
      if (!lease.acquired) {
        await getDb().update(calendarMutationQueue).set({ status: "pending", processingToken: null, processingStartedAt: null, availableAt: addMinutes(new Date(), 1), updatedAt: new Date() }).where(claimCondition(item));
        results.push({ id: item.id, status: "deferred" });
      } else results.push({ id: item.id, status: lease.value ? "completed" : "superseded" });
    } catch (error) {
      const attempts = item.attempts + 1;
      const conflict = isEtagConflict(error) || (item.operation === "update_event" && error instanceof GoogleCalendarApiError && [404, 410].includes(error.status));
      const final = attempts >= 8 || conflict || !isRetryableCalendarError(error);
      await getDb().transaction(async (tx) => {
        await lockCalendarIntents(tx, item.externalCalendarId);
        const [current] = await tx.update(calendarMutationQueue).set({ status: conflict ? "conflict" : final ? "failed" : "pending", processingToken: null, processingStartedAt: null, attempts, availableAt: addMinutes(new Date(), Math.min(2 ** attempts, 60)), lastError: error instanceof Error ? error.message.slice(0, 500) : "Calendar mutation failed", completedAt: final ? new Date() : null, updatedAt: new Date() }).where(claimCondition(item)).returning();
        if (current && final && item.externalEventId) {
          await tx.update(externalEvents).set({ syncState: conflict ? "conflict" : "failed", updatedAt: new Date() }).where(eq(externalEvents.id, item.externalEventId));
          const blocks = await tx.update(timeBlocks).set({ syncState: conflict ? "conflict" : "failed", syncError: "복구함에서 변경 내용을 확인하세요.", updatedAt: new Date() }).where(eq(timeBlocks.externalEventId, item.externalEventId)).returning({ id: timeBlocks.id });
          await cancelTimeBlockReminderJobsInTransaction(tx, item.userId, blocks.map((block) => block.id));
        }
      });
      results.push({ id: item.id, status: final ? "failed" : "retrying" });
    }
  }
  return results;
}

export async function retryFailedCalendarMutations(userId: string) {
  return getDb().transaction(async (tx) => {
    const candidates = await tx.select({ calendarId: calendarMutationQueue.externalCalendarId }).from(calendarMutationQueue).where(and(eq(calendarMutationQueue.userId, userId), eq(calendarMutationQueue.status, "failed")));
    for (const calendarId of [...new Set(candidates.map((row) => row.calendarId))].sort()) await lockCalendarIntents(tx, calendarId);
    const rows = await tx.select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.userId, userId), eq(calendarMutationQueue.status, "failed"))).for("update");
    const retried: Array<{ id: string; externalEventId: string | null }> = [];
    for (const item of rows) {
      const [event] = item.externalEventId ? await tx.select().from(externalEvents).where(eq(externalEvents.id, item.externalEventId)) : [];
      if (event?.syncState === "conflict" || event?.recoveryRequired) continue;
      await tx.update(calendarMutationQueue).set({ status: "pending", processingToken: null, processingStartedAt: null, attempts: 0, availableAt: new Date(), completedAt: null, lastError: null, updatedAt: new Date() }).where(eq(calendarMutationQueue.id, item.id));
      if (event) {
        await tx.update(externalEvents).set({ syncState: "pending", syncError: null, updatedAt: new Date() }).where(eq(externalEvents.id, event.id));
        await tx.update(timeBlocks).set({ syncState: "pending", syncError: null, updatedAt: new Date() }).where(eq(timeBlocks.externalEventId, event.id));
      }
      retried.push({ id: item.id, externalEventId: item.externalEventId });
    }
    return retried;
  });
}

export async function listCalendarRecovery(userId: string) {
  const [intents, orphans] = await Promise.all([
    getDb().select({ intent: calendarMutationQueue, title: externalEvents.title }).from(calendarMutationQueue).leftJoin(externalEvents, eq(externalEvents.id, calendarMutationQueue.externalEventId)).where(and(eq(calendarMutationQueue.userId, userId), inArray(calendarMutationQueue.status, activeIntentStatuses))).orderBy(asc(calendarMutationQueue.createdAt)),
    getDb().select({ id: externalEvents.id, title: externalEvents.title }).from(externalEvents).where(and(eq(externalEvents.userId, userId), eq(externalEvents.recoveryRequired, true))),
  ]);
  return { intents: intents.map(({ intent, title }) => ({ id: intent.id, title: title ?? "일정", operation: intent.operation, status: intent.status, payload: intent.payload, updatedAt: intent.updatedAt.toISOString(), lastError: intent.lastError })), orphans };
}

export async function getCalendarRecoveryCount(userId: string) {
  const [row] = await getDb().execute<{ count: number }>(sql`select (
    (select count(*) from ${calendarMutationQueue} where ${calendarMutationQueue.userId} = ${userId} and ${calendarMutationQueue.status} in ('failed', 'conflict', 'paused'))
    + (select count(*) from ${externalEvents} where ${externalEvents.userId} = ${userId} and ${externalEvents.recoveryRequired} = true)
  )::int as count`).then((result) => result.rows);
  return row?.count ?? 0;
}

async function readRemote(userId: string, calendar: Calendar, event: Event) {
  try { return await googleCalendarRequest<GoogleCalendarEvent>(userId, calendarPath(calendar.googleCalendarId, `/events/${encodeURIComponent(event.googleEventId)}`)); }
  catch (error) { if (error instanceof GoogleCalendarApiError && [404, 410].includes(error.status)) return null; throw error; }
}
export async function inspectCalendarIntent(userId: string, intentId: string) {
  const [intent] = await getDb().select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.id, intentId), eq(calendarMutationQueue.userId, userId)));
  if (!intent?.externalEventId) throw new PublicHttpError(404, "INTENT_NOT_FOUND", "변경 요청을 찾을 수 없습니다.");
  const event = await getOwnedEvent(userId, intent.externalEventId);
  const calendar = await getOwnedCalendar(userId, intent.externalCalendarId);
  if (!event || !calendar) throw recoveryRequired();
  const remote = await readRemote(userId, calendar, event);
  return { id: intent.id, updatedAt: intent.updatedAt.toISOString(), payload: intent.payload, operation: intent.operation, remote, remoteEtag: remote?.etag ?? null };
}

export async function resolveCalendarIntent(userId: string, intentId: string, input: { action: "cancel" | "reapply" | "edit"; expectedUpdatedAt?: string; remoteEtag?: string | null; payload?: CalendarEventInput }) {
  const [initial] = await getDb().select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.id, intentId), eq(calendarMutationQueue.userId, userId)));
  if (!initial) throw new PublicHttpError(404, "INTENT_NOT_FOUND", "변경 요청을 찾을 수 없습니다.");
  if (!activeIntentStatuses.includes(initial.status) || initial.status === "processing") throw busy();
  const calendar = await getOwnedCalendar(userId, initial.externalCalendarId);
  const event = initial.externalEventId ? await getOwnedEvent(userId, initial.externalEventId) : undefined;
  if (!calendar || !event) throw recoveryRequired();
  const lease = await withCalendarOperationLease(calendar, async (locked) => {
    const unattemptedCreate = initial.operation === "create_event" && initial.attempts === 0 && initial.status === "pending";
    const remote = input.action === "cancel" && unattemptedCreate ? null : await readRemote(userId, locked, event);
    if (input.action !== "cancel" && (!Object.hasOwn(input, "remoteEtag") || input.remoteEtag !== (remote?.etag ?? null))) throw new PublicHttpError(409, "REMOTE_CHANGED", "원격 일정이 변경됐습니다. 비교 내용을 다시 확인하세요.");
    return getDb().transaction(async (tx) => {
      await lockCalendarIntents(tx, calendar.id);
      if (!await leaseCurrent(tx, locked)) throw busy();
      const [item] = await tx.select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.id, intentId), eq(calendarMutationQueue.userId, userId))).for("update");
      if (!item || item.status === "processing" || !activeIntentStatuses.includes(item.status) || item.updatedAt.getTime() !== initial.updatedAt.getTime() || (input.expectedUpdatedAt && item.updatedAt.toISOString() !== input.expectedUpdatedAt)) throw busy();
      if (input.action === "cancel") {
        await tx.update(calendarMutationQueue).set({ status: "canceled", processingToken: null, processingStartedAt: null, completedAt: new Date(), updatedAt: new Date() }).where(eq(calendarMutationQueue.id, item.id));
        if (remote && remote.status !== "cancelled") {
          for (const raw of item.rollbackBlocks ?? []) {
            const block = rollbackBlockSchema.parse(raw);
            const [task] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.id, block.taskId), eq(tasks.userId, userId)));
            if (task && block.userId === userId) await tx.insert(timeBlocks).values({ ...block, externalEventId: event.id, externalCalendarId: calendar.id }).onConflictDoNothing();
          }
          await persistRemote(tx, userId, locked, remote, event.id);
        } else await removeEvent(tx, userId, event.id);
        if (unattemptedCreate && !remote) {
          await tx.delete(calendarMutationQueue).where(eq(calendarMutationQueue.id, item.id));
          await tx.delete(externalEvents).where(eq(externalEvents.id, event.id));
        }
        return { resolved: true, queued: false };
      }
      if (remote?.status === "cancelled" || (!remote && item.operation !== "create_event")) throw new PublicHttpError(409, "REMOTE_DELETED", "원격 일정이 삭제되었습니다. 이 변경을 취소한 뒤 새 일정을 만드세요.");
      if (input.action === "edit" && item.operation === "delete_event") throw new PublicHttpError(400, "INVALID_RESOLUTION", "삭제 요청은 재적용하거나 취소할 수 있습니다.");
      const payload = input.action === "edit" ? intentPayloadSchema.parse({ ...item.payload, ...input.payload, googleEventId: event.googleEventId, extendedProperties: (item.payload as CalendarEventInput).extendedProperties }) : item.operation === "delete_event" ? {} : intentPayloadSchema.parse(item.payload);
      await tx.update(calendarMutationQueue).set({ payload, operation: item.operation === "create_event" && remote ? "update_event" : item.operation, expectedEtag: remote?.etag ?? null, status: "pending", attempts: 0, processingToken: null, processingStartedAt: null, completedAt: null, lastError: null, availableAt: new Date(), updatedAt: new Date() }).where(eq(calendarMutationQueue.id, item.id));
      await tx.update(externalEvents).set({ syncState: item.operation === "delete_event" ? "deleted" : "pending", recoveryRequired: false, remoteSnapshot: remote, updatedAt: new Date() }).where(eq(externalEvents.id, event.id));
      if (input.action === "edit") {
        const parsed = intentPayloadSchema.parse(payload);
        const normalized = normalizeGoogleEvent({ ...toGoogleEventBody(parsed), description: parsed.description ?? undefined, location: parsed.location ?? undefined, id: event.googleEventId }, calendar.timeZone)!;
        await tx.update(externalEvents).set({ ...normalized, etag: remote?.etag ?? event.etag, syncState: "pending", remoteSnapshot: remote }).where(eq(externalEvents.id, event.id));
        await tx.update(timeBlocks).set({ startsAt: normalized.startsAt, endsAt: normalized.endsAt, timeZone: normalized.timeZone, syncState: "pending", updatedAt: new Date() }).where(eq(timeBlocks.externalEventId, event.id));
      }
      const blocks = await tx.update(timeBlocks).set({ syncState: "pending", syncError: null, updatedAt: new Date() }).where(and(eq(timeBlocks.userId, userId), eq(timeBlocks.externalEventId, event.id))).returning({ id: timeBlocks.id, userId: timeBlocks.userId, startsAt: timeBlocks.startsAt });
      for (const block of blocks) await syncTimeBlockReminderJobInTransaction(tx, block);
      return { resolved: true, queued: true };
    });
  });
  if (!lease.acquired) throw busy();
  return lease.value;
}

export async function inspectCalendarOrphan(userId: string, eventId: string) {
  const event = await getOwnedEvent(userId, eventId);
  if (!event?.recoveryRequired) throw new PublicHttpError(404, "RECOVERY_NOT_FOUND", "복구할 일정을 찾을 수 없습니다.");
  const calendar = await getOwnedCalendar(userId, event.externalCalendarId);
  if (!calendar) throw recoveryRequired();
  const remote = await readRemote(userId, calendar, event);
  return { id: event.id, updatedAt: event.updatedAt.toISOString(), localDeleted: Boolean(event.deletedAt), payload: {
    summary: event.title, description: event.description, location: event.location,
    startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString(), allDay: event.allDay, timeZone: event.timeZone,
  }, remote, remoteEtag: remote?.etag ?? null };
}
export async function resolveCalendarOrphan(userId: string, eventId: string, input: { action: "remote" | "recreate" | "delete"; expectedUpdatedAt: string; remoteEtag: string | null }) {
  const initial = await getOwnedEvent(userId, eventId);
  if (!initial?.recoveryRequired) throw new PublicHttpError(404, "RECOVERY_NOT_FOUND", "복구할 일정을 찾을 수 없습니다.");
  const calendar = await getOwnedCalendar(userId, initial.externalCalendarId);
  if (!calendar) throw recoveryRequired();
  const lease = await withCalendarOperationLease(calendar, async (locked) => {
    const remote = await readRemote(userId, locked, initial);
    if ((remote?.etag ?? null) !== input.remoteEtag) throw new PublicHttpError(409, "REMOTE_CHANGED", "원격 변경을 다시 확인하세요.");
    return getDb().transaction(async (tx) => {
      await lockCalendarIntents(tx, calendar.id);
      if (!await leaseCurrent(tx, locked)) throw busy();
      const [event] = await tx.select().from(externalEvents).where(and(eq(externalEvents.id, eventId), eq(externalEvents.userId, userId))).for("update");
      if (!event?.recoveryRequired || event.updatedAt.toISOString() !== input.expectedUpdatedAt) throw busy();
      if (input.action === "remote") {
        if (remote && remote.status !== "cancelled") await persistRemote(tx, userId, locked, remote, event.id);
        else await removeEvent(tx, userId, event.id);
        return { resolved: true, queued: false };
      }
      if (input.action === "delete") {
        if (!event.deletedAt) throw new PublicHttpError(400, "INVALID_RESOLUTION", "삭제 상태로 복원된 일정만 이 작업을 사용할 수 있습니다.");
        if (!remote || remote.status === "cancelled") {
          await removeEvent(tx, userId, event.id);
          return { resolved: true, queued: false };
        }
        if (!remote.etag) throw recoveryRequired();
        await tx.update(externalEvents).set({ recoveryRequired: false, remoteSnapshot: remote, etag: remote.etag }).where(eq(externalEvents.id, event.id));
        const queued = await enqueueCalendarIntent(tx, userId, locked, "delete_event", null, event.id, remote.etag);
        return { resolved: true, queued: true, queueId: queued.intent.id };
      }
      if (remote && remote.status !== "cancelled") throw new PublicHttpError(409, "REMOTE_EXISTS", "원격에 일정이 있습니다. 원격 내용을 채택한 뒤 수정하세요.");
      const [block] = await tx.select().from(timeBlocks).where(and(eq(timeBlocks.userId, userId), eq(timeBlocks.externalEventId, event.id)));
      await tx.update(externalEvents).set({ recoveryRequired: false, googleEventId: randomUUID().replaceAll("-", ""), etag: null, deletedAt: null }).where(eq(externalEvents.id, event.id));
      const queued = await enqueueCalendarIntent(tx, userId, calendar, "create_event", { summary: event.title, description: event.description, location: event.location,
        startsAt: event.startsAt.toISOString(), endsAt: event.endsAt.toISOString(), allDay: event.allDay, timeZone: event.timeZone,
        ...(block ? { extendedProperties: { private: { lifeOsTaskId: block.taskId, lifeOsTimeBlockId: block.id } } } : {}),
      }, event.id);
      return { resolved: true, queued: true, queueId: queued.intent.id };
    });
  });
  if (!lease.acquired) throw busy();
  return lease.value;
}
