import "server-only";

import { randomUUID } from "node:crypto";

import { addMinutes } from "date-fns";
import { and, asc, eq, inArray, isNull, lt, lte, or } from "drizzle-orm";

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
import { withCalendarOperationLease } from "@/modules/calendar/operation-lease";
import { isEtagConflict, isRetryableCalendarError } from "@/modules/calendar/policy";
import {
  findSchedulingConflicts,
  getLifeOsCalendar,
  getOwnedCalendar,
  getOwnedEvent,
  getOwnedTimeBlock,
} from "@/modules/calendar/repository";
import type { CalendarEventInput, GoogleCalendarEvent } from "@/modules/calendar/types";
import {
  cancelTimeBlockReminderJobsInTransaction,
  syncTimeBlockReminderJobInTransaction,
} from "@/modules/notifications/repository";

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
  return db.transaction(async (tx) => {
    const [event] = await tx
      .insert(externalEvents)
      .values({ userId, externalCalendarId: calendar.id, ...normalized })
      .onConflictDoUpdate({
        target: [externalEvents.externalCalendarId, externalEvents.googleEventId],
        set: normalized,
      })
      .returning();

    const timeBlockId = remote.extendedProperties?.private?.lifeOsTimeBlockId;
    if (timeBlockId) {
      const [block] = await tx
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
        .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)))
        .returning({
          id: timeBlocks.id,
          userId: timeBlocks.userId,
          startsAt: timeBlocks.startsAt,
        });
      if (block) await syncTimeBlockReminderJobInTransaction(tx, block);
    }
    return event;
  });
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

async function queueCalendarEventCreate(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  createInput: CalendarEventInput & { googleEventId: string },
): Promise<CreateResult> {
  const event = await persistPendingEvent(userId, calendar, createInput);
  const queueId = await queueMutation({
    userId,
    calendarId: calendar.id,
    externalEventId: event.id,
    operation: "create_event",
    payload: createInput as unknown as Record<string, unknown>,
  });
  return { queued: true, queueId, event };
}

async function queueCalendarEventUpdate(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  event: typeof externalEvents.$inferSelect,
  input: CalendarEventInput & { expectedEtag: string },
) {
  await getDb()
    .update(externalEvents)
    .set({
      title: input.summary,
      description: input.description ?? null,
      location: input.location ?? null,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      allDay: Boolean(input.allDay),
      timeZone: input.timeZone ?? calendar.timeZone,
      syncState: "pending",
      syncError: "Google update queued",
      deletedAt: null,
      updatedAt: new Date(),
    })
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

async function queueCalendarEventDelete(
  userId: string,
  calendar: typeof externalCalendars.$inferSelect,
  event: typeof externalEvents.$inferSelect,
  expectedEtag: string,
) {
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

  const queuedInput = createInput as CalendarEventInput & { googleEventId: string };
  const lease = await withCalendarOperationLease(calendar, async (lockedCalendar) => {
    try {
      const remote = await googleCalendarRequest<GoogleCalendarEvent>(
        userId,
        calendarPath(lockedCalendar.googleCalendarId, "/events"),
        { method: "POST", body: JSON.stringify(toGoogleEventBody(createInput)) },
      );
      return {
        queued: false as const,
        event: await persistRemoteEvent(userId, lockedCalendar, remote),
      };
    } catch (error) {
      if (!isRetryable(error)) throw error;
      return queueCalendarEventCreate(userId, lockedCalendar, queuedInput);
    }
  });

  if (!lease.acquired) {
    return queueCalendarEventCreate(userId, calendar, queuedInput);
  }

  return lease.value;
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

  const lease = await withCalendarOperationLease(calendar, async (lockedCalendar) => {
    try {
      const remote = await googleCalendarRequest<GoogleCalendarEvent>(
        userId,
        calendarPath(
          lockedCalendar.googleCalendarId,
          `/events/${encodeURIComponent(event.googleEventId)}`,
        ),
        {
          method: "PATCH",
          headers: { "If-Match": input.expectedEtag },
          body: JSON.stringify(toGoogleEventBody(input)),
        },
      );
      return {
        queued: false as const,
        event: await persistRemoteEvent(userId, lockedCalendar, remote),
      };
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
      return queueCalendarEventUpdate(userId, lockedCalendar, event, input);
    }
  });

  if (!lease.acquired) {
    return queueCalendarEventUpdate(userId, calendar, event, input);
  }

  return lease.value;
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

  const lease = await withCalendarOperationLease(calendar, async (lockedCalendar) => {
    try {
      await googleCalendarRequest<void>(
        userId,
        calendarPath(
          lockedCalendar.googleCalendarId,
          `/events/${encodeURIComponent(event.googleEventId)}`,
        ),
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
      return queueCalendarEventDelete(userId, lockedCalendar, event, expectedEtag);
    }
  });

  if (!lease.acquired) {
    return queueCalendarEventDelete(userId, calendar, event, expectedEtag);
  }

  return lease.value;
}

async function markEventDeleted(eventId: string) {
  const db = getDb();
  await db.transaction(async (tx) => {
    const blockRows = await tx
      .select({ id: timeBlocks.id, userId: timeBlocks.userId })
      .from(timeBlocks)
      .where(eq(timeBlocks.externalEventId, eventId));
    for (const userId of new Set(blockRows.map((block) => block.userId))) {
      await cancelTimeBlockReminderJobsInTransaction(
        tx,
        userId,
        blockRows.filter((block) => block.userId === userId).map((block) => block.id),
      );
    }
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
  await getDb().transaction(async (tx) => {
    const [block] = await tx
      .insert(timeBlocks)
      .values({
        id: timeBlockId,
        userId,
        taskId: task.id,
        externalCalendarId: calendar.id,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        timeZone: input.timeZone,
        syncState: "pending",
      })
      .returning({
        id: timeBlocks.id,
        userId: timeBlocks.userId,
        startsAt: timeBlocks.startsAt,
      });
    await syncTimeBlockReminderJobInTransaction(tx, block);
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
    await getDb().transaction(async (tx) => {
      await cancelTimeBlockReminderJobsInTransaction(tx, userId, [timeBlockId]);
      await tx.delete(timeBlocks).where(eq(timeBlocks.id, timeBlockId));
    });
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
    await getDb().transaction(async (tx) => {
      const [updated] = await tx
        .update(timeBlocks)
        .set({
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          timeZone: input.timeZone,
          syncState: result.queued ? "pending" : "synced",
          syncError: result.queued ? "Google update queued" : null,
          updatedAt: new Date(),
        })
        .where(and(eq(timeBlocks.id, block.id), eq(timeBlocks.userId, userId)))
        .returning({
          id: timeBlocks.id,
          userId: timeBlocks.userId,
          startsAt: timeBlocks.startsAt,
        });
      if (updated) await syncTimeBlockReminderJobInTransaction(tx, updated);
    });
    return { ...result, conflicts, timeBlockId: block.id };
  }

  if (block.externalEventId && block.eventSyncState === "pending") {
    const calendar = block.externalCalendarId
      ? await getOwnedCalendar(userId, block.externalCalendarId)
      : null;
    if (!calendar) {
      throw new PublicHttpError(
        409,
        "TIME_BLOCK_CALENDAR_MISSING",
        "시간 블록의 Google 캘린더 연결을 찾을 수 없습니다.",
      );
    }
    const lease = await withCalendarOperationLease(calendar, () =>
      updatePendingTimeBlock(userId, block.externalEventId!, block.id, eventInput),
    );
    if (!lease.acquired) {
      throw new PublicHttpError(
        409,
        "CALENDAR_BUSY",
        "캘린더 동기화가 진행 중입니다. 잠시 후 다시 시도하세요.",
      );
    }
    const queueId = lease.value;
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
    const calendar = block.externalCalendarId
      ? await getOwnedCalendar(userId, block.externalCalendarId)
      : null;
    if (!calendar) {
      throw new PublicHttpError(
        409,
        "TIME_BLOCK_CALENDAR_MISSING",
        "시간 블록의 Google 캘린더 연결을 찾을 수 없습니다.",
      );
    }
    const lease = await withCalendarOperationLease(calendar, () =>
      cancelPendingTimeBlock(userId, block.id, block.externalEventId!),
    );
    if (!lease.acquired) {
      throw new PublicHttpError(
        409,
        "CALENDAR_BUSY",
        "캘린더 동기화가 진행 중입니다. 잠시 후 다시 시도하세요.",
      );
    }
    return { queued: false as const, canceledPendingCreate: true };
  }
  await getDb().transaction(async (tx) => {
    await cancelTimeBlockReminderJobsInTransaction(tx, userId, [block.id]);
    await tx
      .delete(timeBlocks)
      .where(and(eq(timeBlocks.id, block.id), eq(timeBlocks.userId, userId)));
  });
  return { queued: false as const };
}

async function cancelPendingTimeBlock(
  userId: string,
  timeBlockId: string,
  externalEventId: string,
) {
  await getDb().transaction(async (tx) => {
    const canceled = await tx
      .delete(calendarMutationQueue)
      .where(
        and(
          eq(calendarMutationQueue.userId, userId),
          eq(calendarMutationQueue.externalEventId, externalEventId),
          eq(calendarMutationQueue.status, "pending"),
        ),
      )
      .returning({ id: calendarMutationQueue.id });
    if (canceled.length === 0) {
      throw new PublicHttpError(
        409,
        "TIME_BLOCK_QUEUE_BUSY",
        "Google 생성 요청이 처리 중입니다. 잠시 후 다시 시도하세요.",
      );
    }
    await cancelTimeBlockReminderJobsInTransaction(tx, userId, [timeBlockId]);
    await tx.delete(timeBlocks).where(eq(timeBlocks.id, timeBlockId));
    await tx.delete(externalEvents).where(eq(externalEvents.id, externalEventId));
  });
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
          eq(calendarMutationQueue.status, "pending"),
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
    const [updatedBlock] = await tx
      .update(timeBlocks)
      .set({
        startsAt: new Date(eventInput.startsAt),
        endsAt: new Date(eventInput.endsAt),
        timeZone: eventInput.timeZone ?? "Asia/Seoul",
        syncState: "pending",
        syncError: "Google create queued",
        updatedAt: new Date(),
      })
      .where(and(eq(timeBlocks.id, timeBlockId), eq(timeBlocks.userId, userId)))
      .returning({
        id: timeBlocks.id,
        userId: timeBlocks.userId,
        startsAt: timeBlocks.startsAt,
      });
    if (updatedBlock) {
      await syncTimeBlockReminderJobInTransaction(tx, updatedBlock);
    }
    return queuedCreate.id;
  });
}

export async function processCalendarMutationQueue(limit = 25, userId?: string) {
  const db = getDb();
  const queued = await claimCalendarMutations(limit, userId);
  const results: Array<{ id: string; status: string }> = [];

  for (const item of queued) {
    const calendar = await getOwnedCalendar(item.userId, item.externalCalendarId);
    if (!calendar) {
      await db
        .update(calendarMutationQueue)
        .set({
          status: "failed",
          processingStartedAt: null,
          completedAt: new Date(),
          updatedAt: new Date(),
          lastError: "Calendar no longer exists.",
        })
        .where(eq(calendarMutationQueue.id, item.id));
      results.push({ id: item.id, status: "failed" });
      continue;
    }

    try {
      const lease = await withCalendarOperationLease(calendar, async (lockedCalendar) => {
        if (item.operation === "create_event") {
          const input = item.payload as CalendarEventInput;
          let remote: GoogleCalendarEvent;
          try {
            remote = await googleCalendarRequest<GoogleCalendarEvent>(
              item.userId,
              calendarPath(lockedCalendar.googleCalendarId, "/events"),
              { method: "POST", body: JSON.stringify(toGoogleEventBody(input)) },
            );
          } catch (error) {
            // A response can be lost after Google has already created the event.
            // Re-reading the stable ID turns that retry into an idempotent success.
            if (
              !(error instanceof GoogleCalendarApiError) ||
              error.status !== 409 ||
              !input.googleEventId
            ) {
              throw error;
            }
            remote = await googleCalendarRequest<GoogleCalendarEvent>(
              item.userId,
              calendarPath(
                lockedCalendar.googleCalendarId,
                `/events/${encodeURIComponent(input.googleEventId)}`,
              ),
            );
          }
          await persistRemoteEvent(item.userId, lockedCalendar, remote);
          return;
        }

        if (!item.externalEventId) {
          throw new Error("Queued event no longer exists.");
        }
        const event = await getOwnedEvent(item.userId, item.externalEventId);
        if (!event) throw new Error("Queued event no longer exists.");
        const path = calendarPath(
          lockedCalendar.googleCalendarId,
          `/events/${encodeURIComponent(event.googleEventId)}`,
        );
        if (item.operation === "update_event") {
          const remote = await googleCalendarRequest<GoogleCalendarEvent>(
            item.userId,
            path,
            {
              method: "PATCH",
              headers: item.expectedEtag ? { "If-Match": item.expectedEtag } : {},
              body: JSON.stringify(toGoogleEventBody(item.payload as CalendarEventInput)),
            },
          );
          await persistRemoteEvent(item.userId, lockedCalendar, remote);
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
      });

      if (!lease.acquired) {
        await db
          .update(calendarMutationQueue)
          .set({
            status: "pending",
            processingStartedAt: null,
            availableAt: addMinutes(new Date(), 1),
            updatedAt: new Date(),
          })
          .where(eq(calendarMutationQueue.id, item.id));
        results.push({ id: item.id, status: "deferred" });
        continue;
      }

      await db
        .update(calendarMutationQueue)
        .set({
          status: "succeeded",
          processingStartedAt: null,
          completedAt: new Date(),
          updatedAt: new Date(),
          lastError: null,
        })
        .where(eq(calendarMutationQueue.id, item.id));
      results.push({ id: item.id, status: "completed" });
    } catch (error) {
      const attempts = item.attempts + 1;
      const final = attempts >= 8 || isEtagConflict(error) || !isRetryable(error);
      await db
        .update(calendarMutationQueue)
        .set({
          status: final ? "failed" : "pending",
          processingStartedAt: null,
          attempts,
          availableAt: addMinutes(new Date(), Math.min(2 ** attempts, 60)),
          lastError: error instanceof Error ? error.message.slice(0, 500) : "Retry failed",
          completedAt: final ? new Date() : null,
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

export async function retryFailedCalendarMutations(userId: string) {
  const db = getDb();
  const now = new Date();
  return db.transaction(async (tx) => {
    const retried = await tx
      .update(calendarMutationQueue)
      .set({
        status: "pending",
        processingStartedAt: null,
        attempts: 0,
        availableAt: now,
        lastError: null,
        completedAt: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(calendarMutationQueue.userId, userId),
          eq(calendarMutationQueue.status, "failed"),
        ),
      )
      .returning({
        id: calendarMutationQueue.id,
        externalEventId: calendarMutationQueue.externalEventId,
      });
    const eventIds = retried
      .map((item) => item.externalEventId)
      .filter((id): id is string => Boolean(id));

    if (eventIds.length > 0) {
      await tx
        .update(externalEvents)
        .set({ syncState: "pending", syncError: null, updatedAt: now })
        .where(inArray(externalEvents.id, eventIds));
      await tx
        .update(timeBlocks)
        .set({ syncState: "pending", syncError: null, updatedAt: now })
        .where(inArray(timeBlocks.externalEventId, eventIds));
    }

    return retried;
  });
}

async function claimCalendarMutations(limit: number, userId?: string) {
  const db = getDb();
  const now = new Date();
  const staleProcessingBefore = addMinutes(now, -15);

  return db.transaction(async (tx) => {
    const queued = await tx
      .select()
      .from(calendarMutationQueue)
      .where(
        and(
          userId ? eq(calendarMutationQueue.userId, userId) : undefined,
          or(
            and(
              eq(calendarMutationQueue.status, "pending"),
              lte(calendarMutationQueue.availableAt, now),
            ),
            and(
              eq(calendarMutationQueue.status, "processing"),
              lt(calendarMutationQueue.processingStartedAt, staleProcessingBefore),
            ),
          ),
        ),
      )
      .orderBy(asc(calendarMutationQueue.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true });

    if (queued.length === 0) {
      return queued;
    }

    await tx
      .update(calendarMutationQueue)
      .set({
        status: "processing",
        processingStartedAt: now,
        completedAt: null,
        updatedAt: now,
      })
      .where(inArray(calendarMutationQueue.id, queued.map((item) => item.id)));

    return queued.map((item) => ({
      ...item,
      status: "processing",
      processingStartedAt: now,
      completedAt: null,
    }));
  });
}
