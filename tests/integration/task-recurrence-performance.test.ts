import { randomUUID } from "node:crypto";

import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { taskSeries, tasks, timeBlocks, users } from "@/db/schema";
import { rolloverRecurringTasks } from "@/modules/tasks/recurrence";
import { clearRecurringTaskPreparationCache } from "@/modules/tasks/read-preparation";
import { listTasks } from "@/modules/tasks/repository";

const now = new Date("2026-09-22T03:00:01.000Z");
const storedAt = new Date("2026-09-21T03:00:00.000Z");
const todayOccurrence = new Date("2026-09-22T00:00:00.000Z");
const tomorrowOccurrence = new Date("2026-09-23T00:00:00.000Z");
let userId: string;

beforeEach(async () => {
  clearRecurringTaskPreparationCache();
  const [user] = await getDb().insert(users).values({
    email: `recurrence-performance-${randomUUID()}@life-os.local`,
    timeZone: "Asia/Seoul",
  }).returning({ id: users.id });
  userId = user.id;
});

afterEach(async () => {
  vi.restoreAllMocks();
  clearRecurringTaskPreparationCache();
  await getDb().delete(users).where(eq(users.id, userId));
});

afterAll(async () => {
  await getPool().end();
});

describe("recurring-task read preparation query budget", () => {
  it.each([1, 30, 100])("prepares %i unchanged series with one read and no writes", async (count) => {
    const seriesIds = Array.from({ length: count }, () => randomUUID());
    await getDb().insert(taskSeries).values(seriesIds.map((id) => ({
      ...seriesValues(),
      id,
    })));
    const rootIds = seriesIds.map(() => randomUUID());
    await getDb().insert(tasks).values(seriesIds.map((seriesId, index) => ({
      ...rootValues(seriesId, "2026-09-22"),
      id: rootIds[index],
    })));
    // A child in every occurrence must not be counted as a duplicate root.
    await getDb().insert(tasks).values(seriesIds.map((seriesId, index) => ({
      ...rootValues(seriesId, "2026-09-22"),
      parentTaskId: rootIds[index],
      plannedOn: null,
    })));

    const direct = await captureQueries(() => rolloverRecurringTasks(userId, now));
    expect(direct.result).toEqual({
      series: count, created: 0, skipped: 0, deleted: 0, detached: 0,
    });
    expectReadOnlyQueries(direct.queries, 1);

    const listInput = { view: "routines" as const, limit: 200 };
    const first = await captureQueries(() => listTasks(userId, listInput, now));
    expect(first.result).toHaveLength(count);
    expectReadOnlyQueries(first.queries, 3);
    const sameBucket = await captureQueries(() => listTasks(
      userId, listInput, new Date(now.getTime() + 1_000),
    ));
    expectReadOnlyQueries(sameBucket.queries, 2);
    const nextBucket = await captureQueries(() => listTasks(
      userId, listInput, new Date(now.getTime() + 5_000),
    ));
    expectReadOnlyQueries(nextBucket.queries, 3);

    const series = await getDb().select({ updatedAt: taskSeries.updatedAt })
      .from(taskSeries).where(eq(taskSeries.userId, userId));
    const tree = await getDb().select({ updatedAt: tasks.updatedAt })
      .from(tasks).where(eq(tasks.userId, userId));
    expect(series.every((row) => row.updatedAt.getTime() === storedAt.getTime())).toBe(true);
    expect(tree.every((row) => row.updatedAt.getTime() === storedAt.getTime())).toBe(true);
  });

  it("carries by each series time zone once and preserves child state", async () => {
    const [seoul, losAngeles] = await getDb().insert(taskSeries).values([
      seriesValues(),
      {
        ...seriesValues(),
        timeZone: "America/Los_Angeles",
        startsAt: new Date("2026-09-21T16:00:00.000Z"),
        nextOccurrenceAt: new Date("2026-09-22T16:00:00.000Z"),
      },
    ]).returning();
    const [seoulRoot, laRoot] = await getDb().insert(tasks).values([
      { ...rootValues(seoul.id, "2026-09-21"), seriesOccurrenceAt: new Date("2026-09-21T00:00:00.000Z") },
      { ...rootValues(losAngeles.id, "2026-09-21"), seriesOccurrenceAt: losAngeles.startsAt },
    ]).returning();
    const [child] = await getDb().insert(tasks).values({
      ...rootValues(seoul.id, "2026-09-21"),
      parentTaskId: seoulRoot.id,
      seriesOccurrenceAt: seoulRoot.seriesOccurrenceAt,
      plannedOn: null,
      status: "done",
      completedAt: storedAt,
    }).returning();

    await rolloverRecurringTasks(userId, now);
    const rows = await getDb().select().from(tasks)
      .where(inArray(tasks.id, [seoulRoot.id, laRoot.id, child.id]));
    expect(rows.find((row) => row.id === seoulRoot.id)).toMatchObject({
      plannedOn: "2026-09-22", updatedAt: now,
    });
    expect(rows.find((row) => row.id === laRoot.id)).toMatchObject({
      plannedOn: "2026-09-21", updatedAt: storedAt,
    });
    expect(rows.find((row) => row.id === child.id)).toMatchObject({
      plannedOn: null, status: "done", completedAt: storedAt, updatedAt: storedAt,
    });

    const repeated = await captureQueries(() => rolloverRecurringTasks(
      userId, new Date(now.getTime() + 10_000),
    ));
    expectReadOnlyQueries(repeated.queries, 1);
    const [series] = await getDb().select().from(taskSeries).where(eq(taskSeries.id, seoul.id));
    expect(series.nextOccurrenceAt).toEqual(tomorrowOccurrence);
    expect(series.updatedAt).toEqual(storedAt);
  });

  it("leaves inactive and ended series alone after clearing stale progress", async () => {
    const [inactive, ended] = await getDb().insert(taskSeries).values([
      { ...seriesValues(), isActive: false, generatedThrough: storedAt },
      {
        ...seriesValues(),
        rrule: "FREQ=DAILY;UNTIL=20260921T235959Z",
        startsAt: new Date("2026-09-20T00:00:00.000Z"),
        nextOccurrenceAt: null,
      },
    ]).returning();
    await getDb().insert(tasks).values(rootValues(inactive.id, "2026-09-20"));

    await rolloverRecurringTasks(userId, now);
    const repeated = await captureQueries(() => rolloverRecurringTasks(
      userId, new Date(now.getTime() + 10_000),
    ));
    expectReadOnlyQueries(repeated.queries, 1);
    const series = await getDb().select().from(taskSeries).where(eq(taskSeries.userId, userId));
    expect(series.find((row) => row.id === inactive.id)).toMatchObject({
      nextOccurrenceAt: null, generatedThrough: null, updatedAt: now, isActive: false,
    });
    expect(series.find((row) => row.id === ended.id)).toMatchObject({
      nextOccurrenceAt: null, generatedThrough: null, updatedAt: storedAt, isActive: true,
    });
  });

  it("detects manually added duplicate occurrences and preserves reserved descendants", async () => {
    const [series] = await getDb().insert(taskSeries).values(seriesValues()).returning();
    const [current] = await getDb().insert(tasks).values(rootValues(series.id, "2026-09-22")).returning();
    expectReadOnlyQueries((await captureQueries(() => rolloverRecurringTasks(userId, now))).queries, 1);

    const [past, reserved, removable, completed] = await getDb().insert(tasks).values([
      rootValues(series.id, "2026-09-20"),
      rootValues(series.id, "2026-09-23"),
      rootValues(series.id, "2026-09-24"),
      { ...rootValues(series.id, "2026-09-19"), status: "done" as const, completedAt: storedAt },
    ]).returning();
    const [reservedChild] = await getDb().insert(tasks).values({
      ...rootValues(series.id, "2026-09-23"),
      parentTaskId: reserved.id,
      plannedOn: null,
    }).returning();
    await getDb().insert(timeBlocks).values({
      userId, taskId: reservedChild.id,
      startsAt: new Date("2026-09-23T01:00:00.000Z"),
      endsAt: new Date("2026-09-23T02:00:00.000Z"),
      timeZone: "Asia/Seoul",
    });

    expect(await rolloverRecurringTasks(userId, now)).toEqual({
      series: 1, created: 0, skipped: 1, deleted: 1, detached: 1,
    });
    const rows = await getDb().select().from(tasks).where(eq(tasks.userId, userId));
    expect(rows.find((row) => row.id === current.id)).toMatchObject({ seriesId: series.id, status: "active", updatedAt: storedAt });
    expect(rows.find((row) => row.id === past.id)).toMatchObject({ seriesId: series.id, status: "skipped" });
    expect(rows.find((row) => row.id === reserved.id)).toMatchObject({ seriesId: null, seriesOccurrenceAt: null });
    expect(rows.find((row) => row.id === reservedChild.id)).toMatchObject({ seriesId: null, seriesOccurrenceAt: null, parentTaskId: reserved.id });
    expect(rows.some((row) => row.id === removable.id)).toBe(false);
    expect(rows.find((row) => row.id === completed.id)).toMatchObject({ seriesId: series.id, status: "done", updatedAt: storedAt });
    expectReadOnlyQueries((await captureQueries(() => rolloverRecurringTasks(userId, now))).queries, 1);
  });

  it("repairs a missing root even when its next-occurrence pointer is null", async () => {
    const [series] = await getDb().insert(taskSeries).values({
      ...seriesValues(), nextOccurrenceAt: null,
    }).returning();
    expect(await rolloverRecurringTasks(userId, now, series.id)).toMatchObject({ series: 1, created: 1 });
    const roots = await getDb().select().from(tasks).where(and(
      eq(tasks.seriesId, series.id),
      isNull(tasks.parentTaskId),
      isNull(tasks.deletedAt),
      notInArray(tasks.status, ["done", "canceled", "skipped"]),
    ));
    expect(roots).toEqual([expect.objectContaining({ plannedOn: "2026-09-22", seriesOccurrenceAt: todayOccurrence })]);
    expectReadOnlyQueries((await captureQueries(() => rolloverRecurringTasks(userId, now, series.id))).queries, 1);
  });

  it("rechecks a dirty candidate after waiting for another request's series lock", async () => {
    const [series] = await getDb().insert(taskSeries).values({
      ...seriesValues(), nextOccurrenceAt: null,
    }).returning();
    await getDb().insert(tasks).values(rootValues(series.id, "2026-09-22"));
    const holder = await getPool().connect();
    let rollover: ReturnType<typeof rolloverRecurringTasks> | undefined;
    let transactionOpen = false;
    try {
      await holder.query("begin");
      transactionOpen = true;
      await holder.query("select pg_advisory_xact_lock(hashtext($1))", [series.id]);
      const querySpy = vi.spyOn(Client.prototype, "query");
      rollover = rolloverRecurringTasks(userId, now, series.id);
      await vi.waitFor(() => {
        expect(queryTexts(querySpy).some((query) => query.includes("pg_advisory_xact_lock"))).toBe(true);
      });
      await holder.query(
        "update task_series set next_occurrence_at = $1 where id = $2",
        [tomorrowOccurrence, series.id],
      );
      const callsBeforeUnlock = querySpy.mock.calls.length;
      await holder.query("commit");
      transactionOpen = false;
      expect(await rollover).toMatchObject({ created: 0, skipped: 0, deleted: 0, detached: 0 });
      expect(queryTexts(querySpy).slice(callsBeforeUnlock).some((query) => /^update\b/i.test(query))).toBe(false);
      querySpy.mockRestore();
      const [prepared] = await getDb().select().from(taskSeries).where(eq(taskSeries.id, series.id));
      expect(prepared.updatedAt).toEqual(storedAt);
      expect(prepared.nextOccurrenceAt).toEqual(tomorrowOccurrence);
    } finally {
      if (transactionOpen) await holder.query("rollback");
      holder.release();
      await rollover;
    }
  });
});

function seriesValues() {
  return {
    userId,
    title: "조회 성능 루틴",
    rrule: "FREQ=DAILY",
    timeZone: "Asia/Seoul",
    startsAt: todayOccurrence,
    nextOccurrenceAt: tomorrowOccurrence,
    taskTemplate: {
      title: "조회 성능 루틴", notes: null, status: "active" as const,
      priority: 0, durationMinutes: null, areaId: null, projectId: null,
      waitingFor: null, dueOffsetDays: null, tagIds: [], children: [],
    },
    updatedAt: storedAt,
  };
}

function rootValues(seriesId: string, plannedOn: string) {
  return {
    userId, seriesId, plannedOn,
    title: "조회 성능 루틴", status: "active" as const,
    seriesOccurrenceAt: new Date(`${plannedOn}T00:00:00.000Z`),
    updatedAt: storedAt,
  };
}

function queryTexts(spy: { mock: { calls: readonly (readonly unknown[])[] } }) {
  return spy.mock.calls.map(([query]) => {
    if (typeof query === "string") return query;
    return query && typeof query === "object" && "text" in query
      ? String(query.text)
      : "";
  });
}

async function captureQueries<T>(run: () => Promise<T>) {
  const querySpy = vi.spyOn(Client.prototype, "query");
  try {
    const result = await run();
    return { result, queries: queryTexts(querySpy) };
  } finally {
    querySpy.mockRestore();
  }
}

function expectReadOnlyQueries(queries: string[], count: number) {
  expect(queries).toHaveLength(count);
  expect(queries.every((query) => /^select\b/i.test(query))).toBe(true);
}
