import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { calendarMutationQueue, careerActivities, externalCalendars, externalEvents, googleConnections, tasks } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { enqueueCalendarIntent, processCalendarMutationQueue } from "@/modules/calendar/mutations";
import { calendarEventSchema } from "@/modules/calendar/schemas";
import { getOwnedActivity } from "@/modules/career/repository";
import { withWorkReminderTransaction } from "@/modules/notifications/repository";
import { isValidTimeZone } from "@/modules/settings/schemas";
import { createTaskInTransaction } from "@/modules/tasks/repository";
import { createTaskSchema, type CreateTaskInput } from "@/modules/tasks/schemas";
import type { z } from "zod";

export const careerTaskSchema = createTaskSchema.strict();
export const careerCalendarSchema = calendarEventSchema.strict().refine((input) => isValidTimeZone(input.timeZone), { path: ["timeZone"], message: "유효한 시간대를 입력하세요." });

/** The locked activity is the durable identity; the existing task pipeline keeps reminder semantics. */
export async function createCareerActivityTask(userId: string, activityId: string, input: CreateTaskInput, minimumDate?: string) {
  return withWorkReminderTransaction(userId, async (tx, sync) => {
    const activity = await getOwnedActivity(tx, userId, activityId, true);
    if (activity.taskId) {
      const [task] = await tx.select({ id: tasks.id, title: tasks.title }).from(tasks).where(and(eq(tasks.id, activity.taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)));
      if (!task) throw new PublicHttpError(409, "LINKED_TASK_UNAVAILABLE", "연결된 작업이 삭제되어 있습니다. 연결을 해제한 뒤 다시 생성하세요.");
      return { activity, task, reused: true };
    }
    const task = await createTaskInTransaction(userId, input, { minimumDate }, tx, sync);
    const [linked] = await tx.update(careerActivities).set({ taskId: task.id, updatedAt: new Date() }).where(eq(careerActivities.id, activity.id)).returning();
    return { activity: linked, task: { id: task.id, title: task.title }, reused: false };
  });
}

/** Reuse the calendar queue and commit the local event and career link before any remote I/O. */
export async function createCareerActivityCalendarEvent(userId: string, activityId: string, input: z.infer<typeof careerCalendarSchema>) {
  const created = await getDb().transaction(async (tx) => {
    const activity = await getOwnedActivity(tx, userId, activityId, true);
    if (activity.eventId) {
      const [event] = await tx.select().from(externalEvents).where(and(eq(externalEvents.id, activity.eventId), eq(externalEvents.userId, userId), isNull(externalEvents.deletedAt)));
      if (!event || event.googleStatus === "cancelled") throw new PublicHttpError(409, "LINKED_EVENT_UNAVAILABLE", "연결된 일정이 취소되어 있습니다. 연결을 해제한 뒤 다시 생성하세요.");
      const [intent] = await tx.select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.userId, userId), eq(calendarMutationQueue.externalEventId, event.id))).orderBy(desc(calendarMutationQueue.createdAt));
      return { activity, event, queueId: intent?.id ?? null, reused: true };
    }
    const [calendar] = await tx.select().from(externalCalendars).where(and(eq(externalCalendars.id, input.calendarId), eq(externalCalendars.userId, userId)));
    if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
    const [connection] = await tx.select({ userId: googleConnections.userId }).from(googleConnections).where(eq(googleConnections.userId, userId));
    if (!connection || calendar.permissionLostAt) throw new PublicHttpError(409, "CALENDAR_NOT_CONNECTED", "Google Calendar를 연결한 뒤 일정을 생성하세요. 지원 기록과 작업은 계속 저장할 수 있습니다.");
    const queued = await enqueueCalendarIntent(tx, userId, calendar, "create_event", { ...input, extendedProperties: { private: { lifeOsCareerActivityId: activity.id } } });
    const [linked] = await tx.update(careerActivities).set({ eventId: queued.event.id, updatedAt: new Date() }).where(eq(careerActivities.id, activity.id)).returning();
    return { activity: linked, event: queued.event, queueId: queued.intent.id, reused: false };
  });
  // The queue owns remote failures. Preserve and report the committed identity even if dispatch itself fails.
  if (!created.reused && created.queueId) await processCalendarMutationQueue(1, userId, created.queueId).catch(() => undefined);
  const [event] = await getDb().select().from(externalEvents).where(and(eq(externalEvents.id, created.event.id), eq(externalEvents.userId, userId)));
  const [intent] = created.queueId ? await getDb().select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.id, created.queueId), eq(calendarMutationQueue.userId, userId))) : [];
  return { ...created, event: event ?? created.event, queued: intent ? intent.status !== "succeeded" : false, queueStatus: intent?.status ?? null, queueError: intent?.lastError ?? null };
}
