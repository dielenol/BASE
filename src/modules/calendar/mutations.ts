import "server-only";

import { randomUUID } from "node:crypto";

import { addMinutes } from "date-fns";
import { and, asc, eq, isNull, lte } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  calendarMutationQueue,
  externalCalendars,
  externalEvents,
  tasks,
  timeBlocks,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { GoogleCalendarApiError } from "@/modules/calendar/errors";
import { calendarPath, googleCalendarRequest } from "@/modules/calendar/google-client";
import { normalizeGoogleEvent, toGoogleEventBody } from "@/modules/calendar/normalization";
import { isEtagConflict, isRetryableCalendarError } from "@/modules/calendar/policy";
import {
  findSchedulingConflicts,
  getLifeOsCalendar,
  getOwnedCalendar,
  getOwnedEvent,
  getOwnedTimeBlock,
} from "@/modules/calendar/repository";
import type { CalendarEventInput, GoogleCalendarEvent } from "@/modules/calendar/types";

type CreateResult =
  | { queued: false; event: typeof externalEvents.$inferSelect }
  | { queued: true; queueId: string; event: typeof externalEvents.$inferSelect };

function isRetryable(error: unknown) {
  return isRetryableCalendarError(error);
}

function assertCalendarWritable(calendar: typeof externalCalendars.$inferSelect) {
  if (!["writer", "owner"].includes(calendar.accessRole)) {
    throw new PublicHttpError(403, "CALENDAR_READ_ONLY", "이 캘린더에는 일정을 쓸 수 없습니다.");
  }
}

async function persistRemoteEvent(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  remote: GoogleCalendarEvent,
) {
  const normalized = normalizeGoogleEvent(remote, calendar.timeZone);
  if (!normalized) throw new Error("Google returned an event without a valid time range.");
  const db = getDb();
  const [event] = await db
    .insert(externalEvents)
    .values({ userId, externalCalendarId: calendar.id, ...normalized })
    .onConflictDoUpdate({
      target: [externalEvents.externalCalendarId, externalEvents.googleEventId],
      set: normalized,
    })
    .returning();

  const timeBlockId = remote.extendedProperties?.private?.lifeOsTimeBlockId;
  if (timeBlockId) {
    await db
      .update(timeBlocks)
      .set({
        externalCalendarId: calendar.id,
        externalEventId: event.id,
        startsAt: normalized.startsAt,
        endsAt: normalized.endsAt,
        timeZone: normalized.timeZone,
        syncState: "synced",
        syncError: null,
        updatedAt: new Date(),
      })
      .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)));
  }
  return event;
}

async function persistPendingEvent(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  input: CalendarEventInput & { googleEventId: string },
) {
  const db = getDb();
  const [inserted] = await db
    .insert(externalEvents)
    .values({
      userId,
      externalCalendarId: calendar.id,
      googleEventId: input.googleEventId,
      title: input.summary,
      description: input.description ?? null,
      location: input.location ?? null,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      allDay: Boolean(input.allDay),
      timeZone: input.timeZone ?? calendar.timeZone,
      syncState: "pending",
      syncError: "Google create queued",
      raw: {},
    })
    .onConflictDoNothing()
    .returning();
  const event =
    inserted ??
    (
      await db
        .select()
        .from(externalEvents)
        .where(
          and(
            eq(externalEvents.externalCalendarId, calendar.id),
            eq(externalEvents.googleEventId, input.googleEventId),
          ),
        )
        .limit(1)
    )[0];
  if (!event) throw new Error("Unable to persist the queued Google event.");

  const timeBlockId = input.extendedProperties?.private?.lifeOsTimeBlockId;
  if (timeBlockId) {
    await db
      .update(timeBlocks)
      .set({ externalEventId: event.id, syncState: "pending", updatedAt: new Date() })
      .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)));
  }
  return event;
}

async function queueMutation(input: {
  userId: string;
  calendarId: string;
  externalEventId?: string;
  operation: "create_event" | "update_event" | "delete_event";
  payload: Record<string, unknown>;
  expectedEtag?: string;
}) {
  const [queued] = await getDb()
    .insert(calendarMutationQueue)
    .values({
      userId: input.userId,
      externalCalendarId: input.calendarId,
      externalEventId: input.externalEventId,
      operation: input.operation,
      payload: input.payload,
      expectedEtag: input.expectedEtag,
    })
    .returning({ id: calendarMutationQueue.id });
  return queued.id;
}

export async function createCalendarEvent(
  userId: string,
  calendarRecordId: string,
  input: CalendarEventInput,
): Promise<CreateResult> {
  const calendar = await getOwnedCalendar(userId, calendarRecordId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  assertCalendarWritable(calendar);
  const createInput: CalendarEventInput = {
    ...input,
    googleEventId: input.googleEventId ?? randomUUID().replaceAll("-", ""),
  };

  try {
    const remote = await googleCalendarRequest<GoogleCalendarEvent>(
      userId,
      calendarPath(calendar.googleCalendarId, "/events"),
      { method: "POST", body: JSON.stringify(toGoogleEventBody(createInput)) },
    );
    return { queued: false, event: await persistRemoteEvent(userId, calendar, remote) };
  } catch (error) {
    if (!isRetryable(error)) throw error;
    const event = await persistPendingEvent(
      userId,
      calendar,
      createInput as CalendarEventInput & { googleEventId: string },
    );
    const queueId = await queueMutation({
      userId,
      calendarId: calendar.id,
      externalEventId: event.id,
      operation: "create_event",
      payload: createInput as unknown as Record<string, unknown>,
    });
    return { queued: true, queueId, event };
  }
}

export async function updateCalendarEvent(
  userId: string,
  eventId: string,
  input: CalendarEventInput & { expectedEtag: string },
) {
  const event = await getOwnedEvent(userId, eventId);
  if (!event) throw new PublicHttpError(404, "EVENT_NOT_FOUND", "일정을 찾을 수 없습니다.");
  const calendar = await getOwnedCalendar(userId, event.externalCalendarId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  assertCalendarWritable(calendar);

  try {
    const remote = await googleCalendarRequest<GoogleCalendarEvent>(
      userId,
      calendarPath(calendar.googleCalendarId, `/events/${encodeURIComponent(event.googleEventId)}`),
      {
        method: "PATCH",
        headers: { "If-Match": input.expectedEtag },
        body: JSON.stringify(toGoogleEventBody(input)),
      },
    );
    return { queued: false as const, event: await persistRemoteEvent(userId, calendar, remote) };
  } catch (error) {
    if (error instanceof GoogleCalendarApiError && error.status === 404) {
      await markEventDeleted(event.id);
      throw new PublicHttpError(
        409,
        "EVENT_DELETED",
        "이 일정은 Google Calendar에서 이미 삭제됐습니다.",
      );
    }
    if (isEtagConflict(error)) {
      await getDb()
        .update(externalEvents)
        .set({ syncState: "conflict", syncError: "Google event changed since it was opened." })
        .where(eq(externalEvents.id, event.id));
      throw new PublicHttpError(
        409,
        "ETAG_CONFLICT",
        "배우자 또는 다른 기기에서 일정이 먼저 수정됐습니다. 새 내용을 동기화한 뒤 다시 확인하세요.",
      );
    }
    if (!isRetryable(error)) throw error;
    await getDb()
      .update(externalEvents)
      .set({ syncState: "pending", syncError: "Google update queued", updatedAt: new Date() })
      .where(eq(externalEvents.id, event.id));
    const queueId = await queueMutation({
      userId,
      calendarId: calendar.id,
      externalEventId: event.id,
      operation: "update_event",
      payload: input as unknown as Record<string, unknown>,
      expectedEtag: input.expectedEtag,
    });
    return { queued: true as const, queueId };
  }
}

export async function deleteCalendarEvent(
  userId: string,
  eventId: string,
  expectedEtag: string,
) {
  const event = await getOwnedEvent(userId, eventId);
  if (!event) throw new PublicHttpError(404, "EVENT_NOT_FOUND", "일정을 찾을 수 없습니다.");
  const calendar = await getOwnedCalendar(userId, event.externalCalendarId);
  if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
  assertCalendarWritable(calendar);

  try {
    await googleCalendarRequest<void>(
      userId,
      calendarPath(calendar.googleCalendarId, `/events/${encodeURIComponent(event.googleEventId)}`),
      { method: "DELETE", headers: { "If-Match": expectedEtag } },
    );
    await markEventDeleted(event.id);
    return { queued: false as const };
  } catch (error) {
    if (error instanceof GoogleCalendarApiError && error.status === 404) {
      await markEventDeleted(event.id);
      return { queued: false as const };
    }
    if (isEtagConflict(error)) {
      throw new PublicHttpError(409, "ETAG_CONFLICT", "일정이 이미 변경됐습니다. 동기화 후 다시 시도하세요.");
    }
    if (!isRetryable(error)) throw error;
    const queueId = await queueMutation({
      userId,
      calendarId: calendar.id,
      externalEventId: event.id,
      operation: "delete_event",
      payload: {},
      expectedEtag,
    });
    await markEventDeleted(event.id);
    return { queued: true as const, queueId };
  }
}

async function markEventDeleted(eventId: string) {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(timeBlocks).where(eq(timeBlocks.externalEventId, eventId));
    await tx
      .update(externalEvents)
      .set({ syncState: "deleted", deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(externalEvents.id, eventId));
  });
}

export async function createTimeBlock(
  userId: string,
  input: { taskId: string; startsAt: Date; endsAt: Date; timeZone: string; force: boolean },
) {
  const [task] = await getDb()
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, input.taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .limit(1);
  if (!task) throw new PublicHttpError(404, "TASK_NOT_FOUND", "작업을 찾을 수 없습니다.");
  const calendar = await getLifeOsCalendar(userId);
  if (!calendar) {
    throw new PublicHttpError(409, "LIFE_OS_CALENDAR_MISSING", "Settings에서 Google Calendar를 먼저 연결하세요.");
  }

  const conflicts = await findSchedulingConflicts(userId, input.startsAt, input.endsAt);
  if (conflicts.length > 0 && !input.force) {
    throw new PublicHttpError(
      409,
      "FAMILY_SCHEDULE_CONFLICT",
      "가족 일정과 시간이 겹칩니다. 확인 후 강제로 배치할 수 있습니다.",
      conflicts,
    );
  }

  const timeBlockId = randomUUID();
  await getDb().insert(timeBlocks).values({
    id: timeBlockId,
    userId,
    taskId: task.id,
    externalCalendarId: calendar.id,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    timeZone: input.timeZone,
    syncState: "pending",
  });

  try {
    const result = await createCalendarEvent(userId, calendar.id, {
      summary: `🎯 ${task.title}`,
      description: task.notes,
      startsAt: input.startsAt.toISOString(),
      endsAt: input.endsAt.toISOString(),
      timeZone: input.timeZone,
      extendedProperties: {
        private: { lifeOsTaskId: task.id, lifeOsTimeBlockId: timeBlockId },
      },
    });
    return { timeBlockId, conflicts, ...result };
  } catch (error) {
    await getDb().delete(timeBlocks).where(eq(timeBlocks.id, timeBlockId));
    throw error;
  }
}

export async function updateTimeBlock(
  userId: string,
  timeBlockId: string,
  input: { startsAt: Date; endsAt: Date; timeZone: string; force: boolean },
) {
  const block = await getOwnedTimeBlock(userId, timeBlockId);
  if (!block) {
    throw new PublicHttpError(404, "TIME_BLOCK_NOT_FOUND", "시간 블록을 찾을 수 없습니다.");
  }
  const conflicts = await findSchedulingConflicts(userId, input.startsAt, input.endsAt);
  if (conflicts.length > 0 && !input.force) {
    throw new PublicHttpError(
      409,
      "FAMILY_SCHEDULE_CONFLICT",
      "가족 일정과 시간이 겹칩니다. 확인 후 강제로 배치할 수 있습니다.",
      conflicts,
    );
  }

  const eventInput: CalendarEventInput = {
    summary: `🎯 ${block.taskTitle}`,
    description: block.taskNotes,
    startsAt: input.startsAt.toISOString(),
    endsAt: input.endsAt.toISOString(),
    timeZone: input.timeZone,
    extendedProperties: {
      private: { lifeOsTaskId: block.taskId, lifeOsTimeBlockId: block.id },
    },
  };

  if (block.externalEventId && block.eventEtag) {
    const result = await updateCalendarEvent(userId, block.externalEventId, {
      ...eventInput,
      expectedEtag: block.eventEtag,
    });
    await getDb()
      .update(timeBlocks)
      .set({
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timeZone: input.timeZone,
        syncState: result.queued ? "pending" : "synced",
        syncError: result.queued ? "Google update queued" : null,
        updatedAt: new Date(),
      })
      .where(and(eq(timeBlocks.id, block.id), eq(timeBlocks.userId, userId)));
    return { ...result, conflicts, timeBlockId: block.id };
  }

  if (block.externalEventId && block.eventSyncState === "pending") {
    const queueId = await updatePendingTimeBlock(userId, block.externalEventId, block.id, eventInput);
    return { queued: true as const, queueId, conflicts, timeBlockId: block.id };
  }

  throw new PublicHttpError(
    409,
    "TIME_BLOCK_NOT_SYNCED",
    "시간 블록의 Google 일정 연결을 확인한 뒤 다시 시도하세요.",
  );
}

export async function deleteTimeBlock(userId: string, timeBlockId: string) {
  const block = await getOwnedTimeBlock(userId, timeBlockId);
  if (!block) {
    throw new PublicHttpError(404, "TIME_BLOCK_NOT_FOUND", "시간 블록을 찾을 수 없습니다.");
  }
  if (block.externalEventId && block.eventEtag) {
    return deleteCalendarEvent(userId, block.externalEventId, block.eventEtag);
  }
  if (block.externalEventId && block.eventSyncState === "pending") {
    await getDb().transaction(async (tx) => {
      await tx
        .delete(calendarMutationQueue)
        .where(
          and(
            eq(calendarMutationQueue.userId, userId),
            eq(calendarMutationQueue.externalEventId, block.externalEventId!),
            isNull(calendarMutationQueue.completedAt),
          ),
        );
      await tx.delete(timeBlocks).where(eq(timeBlocks.id, block.id));
      await tx.delete(externalEvents).where(eq(externalEvents.id, block.externalEventId!));
    });
    return { queued: false as const, canceledPendingCreate: true };
  }
  await getDb()
    .delete(timeBlocks)
    .where(and(eq(timeBlocks.id, block.id), eq(timeBlocks.userId, userId)));
  return { queued: false as const };
}

async function updatePendingTimeBlock(
  userId: string,
  externalEventId: string,
  timeBlockId: string,
  eventInput: CalendarEventInput,
) {
  return getDb().transaction(async (tx) => {
    const [queuedCreate] = await tx
      .select()
      .from(calendarMutationQueue)
      .where(
        and(
          eq(calendarMutationQueue.userId, userId),
          eq(calendarMutationQueue.externalEventId, externalEventId),
          eq(calendarMutationQueue.operation, "create_event"),
          isNull(calendarMutationQueue.completedAt),
        ),
      )
      .limit(1);
    if (!queuedCreate) {
      throw new PublicHttpError(
        409,
        "TIME_BLOCK_QUEUE_MISSING",
        "대기 중인 Google 생성 요청을 찾을 수 없습니다.",
      );
    }
    const payload = queuedCreate.payload as CalendarEventInput;
    await tx
      .update(calendarMutationQueue)
      .set({ payload: { ...payload, ...eventInput }, updatedAt: new Date() })
      .where(eq(calendarMutationQueue.id, queuedCreate.id));
    await tx
      .update(externalEvents)
      .set({
        title: eventInput.summary,
        description: eventInput.description ?? null,
        startsAt: new Date(eventInput.startsAt),
        endsAt: new Date(eventInput.endsAt),
        timeZone: eventInput.timeZone ?? "Asia/Seoul",
        updatedAt: new Date(),
      })
      .where(and(eq(externalEvents.id, externalEventId), eq(externalEvents.userId, userId)));
    await tx
      .update(timeBlocks)
      .set({
        startsAt: new Date(eventInput.startsAt),
        endsAt: new Date(eventInput.endsAt),
        timeZone: eventInput.timeZone ?? "Asia/Seoul",
        syncState: "pending",
        syncError: "Google create queued",
        updatedAt: new Date(),
      })
      .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)));
    return queuedCreate.id;
  });
}

export async function processCalendarMutationQueue(limit = 25) {
  const db = getDb();
  const queued = await db
    .select()
    .from(calendarMutationQueue)
    .where(
      and(
        isNull(calendarMutationQueue.completedAt),
        lte(calendarMutationQueue.availableAt, new Date()),
      ),
    )
    .orderBy(asc(calendarMutationQueue.createdAt))
    .limit(limit);
  const results: Array<{ id: string; status: string }> = [];

  for (const item of queued) {
    const calendar = await getOwnedCalendar(item.userId, item.externalCalendarId);
    if (!calendar) {
      await db
        .update(calendarMutationQueue)
        .set({ completedAt: new Date(), updatedAt: new Date(), lastError: "Calendar no longer exists." })
        .where(eq(calendarMutationQueue.id, item.id));
      results.push({ id: item.id, status: "failed" });
      continue;
    }
    try {
      if (item.operation === "create_event") {
        const input = item.payload as CalendarEventInput;
        let remote: GoogleCalendarEvent;
        try {
          remote = await googleCalendarRequest<GoogleCalendarEvent>(
            item.userId,
            calendarPath(calendar.googleCalendarId, "/events"),
            { method: "POST", body: JSON.stringify(toGoogleEventBody(input)) },
          );
        } catch (error) {
          // A response can be lost after Google has already created the event.
          // Re-reading the stable ID turns that retry into an idempotent success.
          if (!(error instanceof GoogleCalendarApiError) || error.status !== 409 || !input.googleEventId) {
            throw error;
          }
          remote = await googleCalendarRequest<GoogleCalendarEvent>(
            item.userId,
            calendarPath(
              calendar.googleCalendarId,
              `/events/${encodeURIComponent(input.googleEventId)}`,
            ),
          );
        }
        await persistRemoteEvent(item.userId, calendar, remote);
      } else if (item.externalEventId) {
        const event = await getOwnedEvent(item.userId, item.externalEventId);
        if (!event) throw new Error("Queued event no longer exists.");
        const path = calendarPath(
          calendar.googleCalendarId,
          `/events/${encodeURIComponent(event.googleEventId)}`,
        );
        if (item.operation === "update_event") {
          const remote = await googleCalendarRequest<GoogleCalendarEvent>(item.userId, path, {
            method: "PATCH",
            headers: item.expectedEtag ? { "If-Match": item.expectedEtag } : {},
            body: JSON.stringify(toGoogleEventBody(item.payload as CalendarEventInput)),
          });
          await persistRemoteEvent(item.userId, calendar, remote);
        } else {
          try {
            await googleCalendarRequest<void>(item.userId, path, {
              method: "DELETE",
              headers: item.expectedEtag ? { "If-Match": item.expectedEtag } : {},
            });
          } catch (error) {
            if (!(error instanceof GoogleCalendarApiError) || error.status !== 404) throw error;
          }
          await markEventDeleted(event.id);
        }
      }

      await db
        .update(calendarMutationQueue)
        .set({ completedAt: new Date(), updatedAt: new Date(), lastError: null })
        .where(eq(calendarMutationQueue.id, item.id));
      results.push({ id: item.id, status: "completed" });
    } catch (error) {
      const attempts = item.attempts + 1;
      const final = attempts >= 8 || isEtagConflict(error) || !isRetryable(error);
      await db
        .update(calendarMutationQueue)
        .set({
          attempts,
          availableAt: addMinutes(new Date(), Math.min(2 ** attempts, 60)),
          lastError: error instanceof Error ? error.message.slice(0, 500) : "Retry failed",
          ...(final ? { completedAt: new Date() } : {}),
          updatedAt: new Date(),
        })
        .where(eq(calendarMutationQueue.id, item.id));
      if (final && item.externalEventId) {
        const state = isEtagConflict(error) ? "conflict" : "failed";
        await db
          .update(externalEvents)
          .set({ syncState: state })
          .where(eq(externalEvents.id, item.externalEventId));
        await db
          .update(timeBlocks)
          .set({ syncState: state, syncError: "Google Calendar mutation failed", updatedAt: new Date() })
          .where(eq(timeBlocks.externalEventId, item.externalEventId));
      }
      results.push({ id: item.id, status: final ? "failed" : "retrying" });
    }
  }
  return results;
}
