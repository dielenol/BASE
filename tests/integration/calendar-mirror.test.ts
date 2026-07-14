import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { calendarMutationQueue, externalCalendars, externalEvents, taskSeries, tasks, timeBlocks, users } from "@/db/schema";
import { deleteTimeBlock, updateTimeBlock } from "@/modules/calendar/mutations";
import { releaseTimeBlocksForEvents } from "@/modules/calendar/repository";
import { generateRecurringTasks } from "@/modules/tasks/recurrence";

const email = `calendar-test-${randomUUID()}@life-os.local`;
let userId: string;
let calendarId: string;

beforeAll(async () => {
  const [user] = await getDb().insert(users).values({ email }).returning();
  userId = user.id;
  const [calendar] = await getDb()
    .insert(externalCalendars)
    .values({
      userId,
      googleCalendarId: `google-${randomUUID()}`,
      name: "Life OS Test",
      kind: "life_os",
      accessRole: "owner",
    })
    .returning();
  calendarId = calendar.id;
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("calendar mirror persistence", () => {
  it("upserts duplicate webhook payloads without duplicating an event", async () => {
    const values = {
      userId,
      externalCalendarId: calendarId,
      googleEventId: "same-google-event",
      title: "first",
      startsAt: new Date("2026-07-14T00:00:00.000Z"),
      endsAt: new Date("2026-07-14T01:00:00.000Z"),
    };
    await getDb().insert(externalEvents).values(values);
    await getDb()
      .insert(externalEvents)
      .values({ ...values, title: "updated", etag: "v2" })
      .onConflictDoUpdate({
        target: [externalEvents.externalCalendarId, externalEvents.googleEventId],
        set: { title: "updated", etag: "v2" },
      });
    const rows = await getDb().select().from(externalEvents).where(eq(externalEvents.googleEventId, "same-google-event"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "updated", etag: "v2" });
  });

  it("releases a deleted Google time block while keeping its task", async () => {
    const [task] = await getDb().insert(tasks).values({ userId, title: "keep me", status: "active" }).returning();
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `delete-${randomUUID()}`,
        title: task.title,
        startsAt: new Date("2026-07-15T00:00:00.000Z"),
        endsAt: new Date("2026-07-15T01:00:00.000Z"),
      })
      .returning();
    await getDb().insert(timeBlocks).values({
      userId,
      taskId: task.id,
      externalCalendarId: calendarId,
      externalEventId: event.id,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
    });
    await releaseTimeBlocksForEvents([event.id]);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.taskId, task.id))).toHaveLength(0);
    expect(await getDb().select().from(tasks).where(eq(tasks.id, task.id))).toHaveLength(1);
  });

  it("updates and cancels a pending time block without duplicating its queue item", async () => {
    const [task] = await getDb()
      .insert(tasks)
      .values({ userId, title: "pending block", status: "active" })
      .returning();
    const [block] = await getDb()
      .insert(timeBlocks)
      .values({
        userId,
        taskId: task.id,
        externalCalendarId: calendarId,
        startsAt: new Date("2026-07-16T00:00:00.000Z"),
        endsAt: new Date("2026-07-16T01:00:00.000Z"),
        syncState: "pending",
      })
      .returning();
    const [event] = await getDb()
      .insert(externalEvents)
      .values({
        userId,
        externalCalendarId: calendarId,
        googleEventId: `pending-${randomUUID()}`,
        title: task.title,
        startsAt: block.startsAt,
        endsAt: block.endsAt,
        syncState: "pending",
      })
      .returning();
    await getDb()
      .update(timeBlocks)
      .set({ externalEventId: event.id })
      .where(eq(timeBlocks.id, block.id));
    const [queued] = await getDb()
      .insert(calendarMutationQueue)
      .values({
        userId,
        externalCalendarId: calendarId,
        externalEventId: event.id,
        operation: "create_event",
        payload: {
          summary: task.title,
          startsAt: block.startsAt.toISOString(),
          endsAt: block.endsAt.toISOString(),
        },
      })
      .returning();

    const startsAt = new Date("2026-07-16T02:30:00.000Z");
    const endsAt = new Date("2026-07-16T04:00:00.000Z");
    expect(
      await updateTimeBlock(userId, block.id, {
        startsAt,
        endsAt,
        timeZone: "Asia/Seoul",
        force: false,
      }),
    ).toMatchObject({ queued: true, queueId: queued.id });
    const [updatedQueue] = await getDb()
      .select()
      .from(calendarMutationQueue)
      .where(eq(calendarMutationQueue.id, queued.id));
    expect(updatedQueue.payload).toMatchObject({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id))).toEqual([
      expect.objectContaining({ startsAt, endsAt }),
    ]);

    expect(await deleteTimeBlock(userId, block.id)).toMatchObject({
      queued: false,
      canceledPendingCreate: true,
    });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id))).toEqual([]);
    expect(await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id))).toEqual([]);
    expect(
      await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.id, queued.id)),
    ).toEqual([]);
  });
});

describe("recurring task persistence", () => {
  it("creates independent occurrences and remains idempotent", async () => {
    const startsAt = new Date("2026-07-14T00:00:00.000Z");
    const [series] = await getDb()
      .insert(taskSeries)
      .values({
        userId,
        title: "repeat me",
        rrule: "FREQ=DAILY;COUNT=2",
        startsAt,
        nextOccurrenceAt: startsAt,
        generationHorizonDays: 7,
        taskTemplate: { status: "active" },
      })
      .returning();

    await generateRecurringTasks(userId, startsAt);
    await generateRecurringTasks(userId, startsAt);
    const occurrences = await getDb().select().from(tasks).where(eq(tasks.seriesId, series.id));
    expect(occurrences).toHaveLength(2);
    expect(occurrences.every((task) => task.seriesOccurrenceAt)).toBe(true);
  });
});
