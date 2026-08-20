import { randomUUID } from "node:crypto";

import { addDays, format, parseISO } from "date-fns";
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  areas,
  calendarMutationQueue,
  externalCalendars,
  externalEvents,
  projects,
  tags,
  taskSeries,
  taskTags,
  tasks,
  timeBlocks,
  users,
  type TaskSeriesTemplateNode,
} from "@/db/schema";
import {
  advanceRecurringSeries,
  cleanupRecurringTaskCopies,
  createRecurringSeries,
  removeTodayRecurringCarryovers,
  rolloverRecurringTasks,
  updateRecurringSeries,
} from "@/modules/tasks/recurrence";
import { getDateKey } from "@/modules/tasks/domain";
import {
  createTask,
  getTaskSeries,
  listTasks,
  updateTask,
} from "@/modules/tasks/repository";

let userId: string;

beforeAll(async () => {
  const [user] = await getDb()
    .insert(users)
    .values({ email: `task-recurrence-${randomUUID()}@life-os.local` })
    .returning();
  userId = user.id;
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, userId));
  await getPool().end();
});

describe("rolling recurring routines", () => {
  it("creates the next tree only after direct parent completion", async () => {
    const [area] = await getDb()
      .insert(areas)
      .values({ userId, name: `운동-${randomUUID()}` })
      .returning();
    const [project] = await getDb()
      .insert(projects)
      .values({ userId, name: `루틴-${randomUUID()}` })
      .returning();
    const [tag] = await getDb()
      .insert(tags)
      .values({ userId, name: `매일-${randomUUID()}` })
      .returning();
    const root = await createTask(userId, {
      title: "운동",
      notes: "매일 몸을 움직인다.",
      status: "active",
      priority: 3,
      plannedOn: "2026-07-16",
      dueOn: "2026-07-18",
      durationMinutes: 40,
      areaId: area.id,
      projectId: project.id,
      tagIds: [tag.id],
    });
    const child = await createTask(userId, {
      title: "턱걸이 + 딥스",
      status: "active",
      priority: 2,
      parentTaskId: root.id,
      dueOn: "2026-07-17",
      areaId: area.id,
      projectId: project.id,
      tagIds: [tag.id],
    });
    const grandchild = await createTask(userId, {
      title: "세트 기록",
      status: "active",
      priority: 1,
      parentTaskId: child.id,
      areaId: area.id,
      projectId: project.id,
      tagIds: [],
    });

    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: "2026-07-16",
      endsOn: null,
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    await rolloverRecurringTasks(
      userId,
      new Date("2026-07-16T03:00:00.000Z"),
    );
    expect(await openRoots(series.id)).toHaveLength(1);

    await updateTask(userId, grandchild.id, { status: "done" });

    const currentTree = await getDb()
      .select({ id: tasks.id, status: tasks.status })
      .from(tasks)
      .where(inArray(tasks.id, [root.id, child.id, grandchild.id]));
    expect(currentTree).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: root.id, status: "active" }),
      expect.objectContaining({ id: child.id, status: "active" }),
      expect.objectContaining({ id: grandchild.id, status: "done" }),
    ]));
    expect(await openRoots(series.id)).toEqual([
      expect.objectContaining({ id: root.id, status: "active" }),
    ]);

    await updateTask(userId, root.id, { status: "done" });

    const occurrenceRoots = await getDb()
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.seriesId, series.id),
          isNull(tasks.parentTaskId),
          isNull(tasks.deletedAt),
        ),
      );
    expect(occurrenceRoots).toHaveLength(2);
    expect(occurrenceRoots.find((task) => task.id === root.id)).toMatchObject({
      status: "done",
    });
    const nextRoot = occurrenceRoots.find((task) => task.id !== root.id)!;
    const expectedPlannedOn = format(
      addDays(parseISO(getDateKey(new Date(), "Asia/Seoul")), 1),
      "yyyy-MM-dd",
    );
    expect(nextRoot).toMatchObject({
      title: "운동",
      status: "active",
      plannedOn: expectedPlannedOn,
      dueOn: format(addDays(parseISO(expectedPlannedOn), 2), "yyyy-MM-dd"),
      areaId: area.id,
      projectId: project.id,
      priority: 3,
      durationMinutes: 40,
    });

    const nextTree = await getDb()
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.seriesId, series.id),
          eq(tasks.seriesOccurrenceAt, nextRoot.seriesOccurrenceAt!),
        ),
      );
    expect(nextTree).toHaveLength(3);
    expect(nextTree.every((task) => task.status === "active")).toBe(true);
    const nextChild = nextTree.find((task) => task.title === "턱걸이 + 딥스")!;
    const nextGrandchild = nextTree.find((task) => task.title === "세트 기록")!;
    expect(nextChild).toMatchObject({
      parentTaskId: nextRoot.id,
      dueOn: format(addDays(parseISO(expectedPlannedOn), 1), "yyyy-MM-dd"),
    });
    expect(nextGrandchild.parentTaskId).toBe(nextChild.id);
    const nextRootTags = await getDb()
      .select()
      .from(taskTags)
      .where(eq(taskTags.taskId, nextRoot.id));
    expect(nextRootTags).toEqual([
      expect.objectContaining({ tagId: tag.id }),
    ]);
    expect(await openRoots(series.id)).toHaveLength(1);
  });

  it("reopens a completed occurrence and removes the generated next tree", async () => {
    const today = getDateKey(new Date(), "Asia/Seoul");
    const root = await createTask(userId, {
      title: `완료취소-${randomUUID()}`,
      status: "active",
      priority: 0,
      plannedOn: today,
      tagIds: [],
    });
    await createTask(userId, {
      title: "완료취소 하위",
      status: "active",
      priority: 0,
      parentTaskId: root.id,
      tagIds: [],
    });
    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: today,
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    await updateTask(userId, root.id, { status: "done" });
    const [generatedNext] = await openRoots(series.id);
    expect(generatedNext.id).not.toBe(root.id);
    const generatedTree = await getDb()
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.seriesId, series.id),
          eq(tasks.seriesOccurrenceAt, generatedNext.seriesOccurrenceAt!),
        ),
      );

    await updateTask(userId, root.id, { status: "active" });

    expect(await openRoots(series.id)).toEqual([
      expect.objectContaining({
        id: root.id,
        status: "active",
        completedAt: null,
      }),
    ]);
    expect(
      await getDb()
        .select({ id: tasks.id })
        .from(tasks)
        .where(inArray(tasks.id, generatedTree.map((task) => task.id))),
    ).toHaveLength(0);
  });

  it("preserves a time-blocked next occurrence as an independent task when reopening", async () => {
    const today = getDateKey(new Date(), "Asia/Seoul");
    const root = await createTask(userId, {
      title: `시간블록완료취소-${randomUUID()}`,
      status: "active",
      priority: 0,
      plannedOn: today,
      tagIds: [],
    });
    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: today,
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    await updateTask(userId, root.id, { status: "done" });
    const [generatedNext] = await openRoots(series.id);
    const startsAt = generatedNext.seriesOccurrenceAt!;
    await getDb().insert(timeBlocks).values({
      userId,
      taskId: generatedNext.id,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60 * 1_000),
      timeZone: "Asia/Seoul",
    });

    await updateTask(userId, root.id, { status: "active" });

    expect(await openRoots(series.id)).toEqual([
      expect.objectContaining({ id: root.id, status: "active" }),
    ]);
    const [preserved] = await getDb()
      .select()
      .from(tasks)
      .where(eq(tasks.id, generatedNext.id));
    expect(preserved).toMatchObject({
      seriesId: null,
      seriesOccurrenceAt: null,
      status: "active",
    });
    expect(
      await getDb()
        .select({ taskId: timeBlocks.taskId })
        .from(timeBlocks)
        .where(eq(timeBlocks.taskId, generatedNext.id)),
    ).toEqual([{ taskId: generatedNext.id }]);
  });

  it("preserves a next occurrence already moved into the current day", async () => {
    const today = getDateKey(new Date(), "Asia/Seoul");
    const root = await createTask(userId, {
      title: `현재회차완료취소-${randomUUID()}`,
      status: "active",
      priority: 0,
      plannedOn: today,
      tagIds: [],
    });
    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: today,
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    await updateTask(userId, root.id, { status: "done" });
    const [generatedNext] = await openRoots(series.id);
    await getDb()
      .update(tasks)
      .set({ plannedOn: today })
      .where(eq(tasks.id, generatedNext.id));

    await updateTask(userId, root.id, { status: "active" });

    expect(await openRoots(series.id)).toEqual([
      expect.objectContaining({ id: root.id, status: "active" }),
    ]);
    const [preserved] = await getDb()
      .select()
      .from(tasks)
      .where(eq(tasks.id, generatedNext.id));
    expect(preserved).toMatchObject({
      plannedOn: today,
      seriesId: null,
      seriesOccurrenceAt: null,
      status: "active",
    });
  });

  it("carries an unfinished tree forward and schedules the next occurrence after completion", async () => {
    const root = await createTask(userId, {
      title: `놓침-${randomUUID()}`,
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const child = await createTask(userId, {
      title: "완료한 하위",
      status: "active",
      priority: 0,
      parentTaskId: root.id,
      tagIds: [],
    });
    const remainingChild = await createTask(userId, {
      title: "이월할 하위",
      status: "active",
      priority: 0,
      parentTaskId: root.id,
      tagIds: [],
    });
    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: "2026-07-14",
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    await getDb()
      .update(tasks)
      .set({ status: "done", completedAt: new Date("2026-07-14T03:00:00.000Z") })
      .where(eq(tasks.id, child.id));

    await rolloverRecurringTasks(
      userId,
      new Date("2026-07-16T03:00:00.000Z"),
    );

    const carriedTree = await getDb()
      .select()
      .from(tasks)
      .where(inArray(tasks.id, [root.id, child.id, remainingChild.id]));
    expect(carriedTree).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: root.id, plannedOn: "2026-07-16", status: "active" }),
      expect.objectContaining({ id: child.id, status: "done" }),
      expect.objectContaining({ id: remainingChild.id, status: "active" }),
    ]));
    const open = await openRoots(series.id);
    expect(open).toEqual([
      expect.objectContaining({ id: root.id, plannedOn: "2026-07-16", status: "active" }),
    ]);
    expect((await getTaskSeries(userId, series.id)).nextOccurrenceAt).toEqual(
      new Date("2026-07-17T00:00:00.000Z"),
    );

    await getDb()
      .update(tasks)
      .set({ status: "done", completedAt: new Date("2026-07-16T03:00:00.000Z") })
      .where(
        and(
          eq(tasks.seriesId, series.id),
          eq(tasks.seriesOccurrenceAt, open[0].seriesOccurrenceAt!),
        ),
      );
    await advanceRecurringSeries(
      userId,
      series.id,
      open[0].seriesOccurrenceAt!,
      new Date("2026-07-16T03:00:00.000Z"),
    );
    expect(await openRoots(series.id)).toEqual([
      expect.objectContaining({ plannedOn: "2026-07-17", status: "active" }),
    ]);
  });

  it("removes only today's carried routines and keeps the next scheduled occurrence", async () => {
    const [owner] = await getDb()
      .insert(users)
      .values({
        email: `carryover-cleanup-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();

    try {
      const manualTask = await createTask(owner.id, {
        title: "유지할 일반 업무",
        status: "active",
        plannedOn: "2026-07-22",
        priority: 0,
        tagIds: [],
      });
      const root = await createTask(owner.id, {
        title: "제거할 이월 루틴",
        status: "active",
        priority: 0,
        tagIds: [],
      });
      const completedChild = await createTask(owner.id, {
        title: "이미 완료한 항목",
        status: "active",
        priority: 0,
        parentTaskId: root.id,
        tagIds: [],
      });
      const openChild = await createTask(owner.id, {
        title: "남은 항목",
        status: "active",
        priority: 0,
        parentTaskId: root.id,
        tagIds: [],
      });
      const { series } = await createRecurringSeries(owner.id, {
        sourceTaskId: root.id,
        frequency: "daily",
        startsOn: "2026-07-20",
        timeZone: "Asia/Seoul",
      }, "Asia/Seoul");
      const [attachedRoot] = await getDb()
        .select({ seriesOccurrenceAt: tasks.seriesOccurrenceAt })
        .from(tasks)
        .where(eq(tasks.id, root.id));
      const originalOccurrenceAt = attachedRoot.seriesOccurrenceAt!;

      await getDb()
        .update(tasks)
        .set({
          status: "done",
          completedAt: new Date("2026-07-20T03:00:00.000Z"),
        })
        .where(eq(tasks.id, completedChild.id));
      const now = new Date("2026-07-22T03:00:00.000Z");
      await rolloverRecurringTasks(owner.id, now);
      const startsAt = new Date("2026-07-22T04:00:00.000Z");
      const endsAt = new Date("2026-07-22T05:00:00.000Z");
      const [calendar] = await getDb()
        .insert(externalCalendars)
        .values({
          userId: owner.id,
          googleCalendarId: `carryover-calendar-${randomUUID()}`,
          name: "이월 정리 캘린더",
          kind: "life_os",
          accessRole: "owner",
        })
        .returning();
      const [event] = await getDb()
        .insert(externalEvents)
        .values({
          userId: owner.id,
          externalCalendarId: calendar.id,
          googleEventId: `carryover-event-${randomUUID()}`,
          title: root.title,
          startsAt,
          endsAt,
          syncState: "pending",
        })
        .returning();
      const [block] = await getDb()
        .insert(timeBlocks)
        .values({
          userId: owner.id,
          taskId: root.id,
          externalCalendarId: calendar.id,
          externalEventId: event.id,
          startsAt,
          endsAt,
          syncState: "pending",
        })
        .returning();
      const [queuedCreate] = await getDb()
        .insert(calendarMutationQueue)
        .values({
          userId: owner.id,
          externalCalendarId: calendar.id,
          externalEventId: event.id,
          operation: "create_event",
          payload: {
            summary: root.title,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
          },
        })
        .returning();

      const result = await removeTodayRecurringCarryovers(
        owner.id,
        "Asia/Seoul",
        now,
      );

      expect(result).toEqual({
        removedTaskIds: [root.id],
        removedCount: 1,
        createdCount: 1,
      });
      const removedTree = await getDb()
        .select({ id: tasks.id, status: tasks.status })
        .from(tasks)
        .where(
          and(
            eq(tasks.seriesId, series.id),
            eq(tasks.seriesOccurrenceAt, originalOccurrenceAt),
          ),
        );
      expect(removedTree).toEqual(expect.arrayContaining([
        { id: root.id, status: "skipped" },
        { id: completedChild.id, status: "done" },
        { id: openChild.id, status: "skipped" },
      ]));
      const [storedManualTask] = await getDb()
        .select({ status: tasks.status, plannedOn: tasks.plannedOn })
        .from(tasks)
        .where(eq(tasks.id, manualTask.id));
      expect(storedManualTask).toEqual({
        status: "active",
        plannedOn: "2026-07-22",
      });
      expect(
        await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, block.id)),
      ).toEqual([]);
      expect(
        await getDb().select().from(externalEvents).where(eq(externalEvents.id, event.id)),
      ).toEqual([]);
      expect(
        await getDb()
          .select()
          .from(calendarMutationQueue)
          .where(eq(calendarMutationQueue.id, queuedCreate.id)),
      ).toEqual([]);
      const [nextRoot] = await openRoots(series.id);
      expect(nextRoot).toMatchObject({
        title: "제거할 이월 루틴",
        status: "active",
        plannedOn: "2026-07-23",
      });

      const repeated = await removeTodayRecurringCarryovers(
        owner.id,
        "Asia/Seoul",
        now,
      );
      expect(repeated).toEqual({
        removedTaskIds: [],
        removedCount: 0,
        createdCount: 0,
      });
      expect((await openRoots(series.id)).map((task) => task.id)).toEqual([
        nextRoot.id,
      ]);
    } finally {
      await getDb().delete(users).where(eq(users.id, owner.id));
    }
  });

  it("keeps an ended series active so extending its end date resumes future occurrences", async () => {
    const [owner] = await getDb()
      .insert(users)
      .values({
        email: `carryover-extension-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();

    try {
      const root = await createTask(owner.id, {
        title: "연장할 이월 루틴",
        status: "active",
        priority: 0,
        tagIds: [],
      });
      const { series } = await createRecurringSeries(owner.id, {
        sourceTaskId: root.id,
        frequency: "daily",
        startsOn: "2026-07-20",
        endsOn: "2026-07-22",
        timeZone: "Asia/Seoul",
      }, "Asia/Seoul");
      const now = new Date("2026-07-22T03:00:00.000Z");
      await rolloverRecurringTasks(owner.id, now);

      expect(
        await removeTodayRecurringCarryovers(owner.id, "Asia/Seoul", now),
      ).toMatchObject({ removedCount: 1, createdCount: 0 });
      expect(await openRoots(series.id)).toEqual([]);
      expect(await getTaskSeries(owner.id, series.id)).toMatchObject({
        isActive: true,
        nextOccurrenceAt: null,
      });

      await rolloverRecurringTasks(owner.id, now);
      expect(await openRoots(series.id)).toEqual([]);

      await updateRecurringSeries(
        owner.id,
        series.id,
        { endsOn: "2026-07-24" },
        now,
      );
      expect(await getTaskSeries(owner.id, series.id)).toMatchObject({
        isActive: true,
      });
      expect(await openRoots(series.id)).toEqual([
        expect.objectContaining({
          title: "연장할 이월 루틴",
          plannedOn: "2026-07-23",
          status: "active",
        }),
      ]);
    } finally {
      await getDb().delete(users).where(eq(users.id, owner.id));
    }
  });

  it("propagates direct parent completion to every open descendant", async () => {
    const root = await createTask(userId, {
      title: `직접완료-${randomUUID()}`,
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const child = await createTask(userId, {
      title: "직접완료 하위",
      status: "active",
      priority: 0,
      parentTaskId: root.id,
      tagIds: [],
    });
    const grandchild = await createTask(userId, {
      title: "직접완료 손자",
      status: "active",
      priority: 0,
      parentTaskId: child.id,
      tagIds: [],
    });

    await updateTask(userId, root.id, { status: "done" });
    const rows = await getDb()
      .select({ status: tasks.status })
      .from(tasks)
      .where(inArray(tasks.id, [root.id, child.id, grandchild.id]));
    expect(rows.every((task) => task.status === "done")).toBe(true);
  });

  it("stops, resumes, and recalculates only the next unstarted occurrence", async () => {
    const root = await createTask(userId, {
      title: `규칙변경-${randomUUID()}`,
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "weekly",
      startsOn: "2026-07-16",
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    const changed = await updateRecurringSeries(userId, series.id, {
      frequency: "daily",
      startsOn: "2026-07-16",
      endsOn: "2026-07-20",
    }, new Date("2026-07-16T03:00:00.000Z"));
    expect(changed.series.rrule).toContain("FREQ=DAILY");
    expect(changed.series.nextOccurrenceAt).toEqual(
      new Date("2026-07-17T00:00:00.000Z"),
    );

    const stopped = await updateRecurringSeries(
      userId,
      series.id,
      { isActive: false },
      new Date("2026-07-16T03:00:00.000Z"),
    );
    expect(stopped.series.isActive).toBe(false);
    expect(await openRoots(series.id)).toHaveLength(1);

    await updateTask(userId, root.id, { status: "done" });
    expect(await openRoots(series.id)).toHaveLength(0);

    const resumed = await updateRecurringSeries(
      userId,
      series.id,
      { isActive: true },
      new Date("2026-07-16T03:00:00.000Z"),
    );
    expect(resumed.series.isActive).toBe(true);
    expect(await openRoots(series.id)).toEqual([
      expect.objectContaining({ plannedOn: "2026-07-17" }),
    ]);
  });

  it("preserves calendar dates across time-zone changes and ignores deleted template references", async () => {
    const [area] = await getDb()
      .insert(areas)
      .values({ userId, name: `삭제영역-${randomUUID()}` })
      .returning();
    const [project] = await getDb()
      .insert(projects)
      .values({ userId, name: `삭제프로젝트-${randomUUID()}` })
      .returning();
    const [tag] = await getDb()
      .insert(tags)
      .values({ userId, name: `삭제태그-${randomUUID()}` })
      .returning();
    const root = await createTask(userId, {
      title: `시간대-${randomUUID()}`,
      status: "active",
      priority: 0,
      plannedOn: "2026-07-16",
      areaId: area.id,
      projectId: project.id,
      tagIds: [tag.id],
    });
    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: "2026-07-16",
      endsOn: "2026-07-20",
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    const changed = await updateRecurringSeries(
      userId,
      series.id,
      { timeZone: "America/Los_Angeles" },
      new Date("2026-07-16T18:00:00.000Z"),
    );
    expect(changed.series.startsAt).toEqual(
      new Date("2026-07-16T16:00:00.000Z"),
    );
    const [current] = await openRoots(series.id);
    expect(current).toMatchObject({ id: root.id, plannedOn: "2026-07-16" });
    expect(current.seriesOccurrenceAt).toEqual(
      new Date("2026-07-16T16:00:00.000Z"),
    );

    await getDb().delete(tags).where(eq(tags.id, tag.id));
    await getDb().delete(projects).where(eq(projects.id, project.id));
    await getDb().delete(areas).where(eq(areas.id, area.id));
    await getDb()
      .update(tasks)
      .set({ status: "done", completedAt: new Date("2026-07-16T18:00:00.000Z") })
      .where(eq(tasks.id, root.id));
    await advanceRecurringSeries(
      userId,
      series.id,
      current.seriesOccurrenceAt!,
      new Date("2026-07-16T18:00:00.000Z"),
    );

    const [next] = await openRoots(series.id);
    expect(next).toMatchObject({
      plannedOn: "2026-07-17",
      areaId: null,
      projectId: null,
    });
    expect(
      await getDb().select().from(taskTags).where(eq(taskTags.taskId, next.id)),
    ).toHaveLength(0);
  });

  it("is idempotent under concurrent rollover requests", async () => {
    const startsAt = new Date("2026-07-16T00:00:00.000Z");
    const [series] = await getDb()
      .insert(taskSeries)
      .values({
        userId,
        title: `동시성-${randomUUID()}`,
        rrule: "FREQ=DAILY",
        startsAt,
        nextOccurrenceAt: startsAt,
        taskTemplate: template("동시성 루틴"),
      })
      .returning();

    await Promise.all([
      rolloverRecurringTasks(userId, startsAt, series.id),
      rolloverRecurringTasks(userId, startsAt, series.id),
    ]);
    expect(await openRoots(series.id)).toHaveLength(1);
  });

  it("cleans legacy future copies while preserving history and detaching time-blocked work", async () => {
    const startsAt = new Date("2026-07-16T00:00:00.000Z");
    const [series] = await getDb()
      .insert(taskSeries)
      .values({
        userId,
        title: `정리-${randomUUID()}`,
        rrule: "FREQ=DAILY",
        startsAt,
        nextOccurrenceAt: startsAt,
        taskTemplate: template("정리 루틴"),
      })
      .returning();
    const [current, blockedFuture, removableFuture, completed] = await getDb()
      .insert(tasks)
      .values([
        recurringRoot(userId, series.id, "정리 루틴", "2026-07-16", "active"),
        recurringRoot(userId, series.id, "시간블록 미래", "2026-07-17", "active"),
        recurringRoot(userId, series.id, "삭제 미래", "2026-07-18", "active"),
        recurringRoot(userId, series.id, "완료 이력", "2026-07-15", "done"),
      ])
      .returning();
    await getDb().insert(timeBlocks).values({
      userId,
      taskId: blockedFuture.id,
      startsAt: new Date("2026-07-17T01:00:00.000Z"),
      endsAt: new Date("2026-07-17T02:00:00.000Z"),
      timeZone: "Asia/Seoul",
    });

    const preview = await cleanupRecurringTaskCopies({
      apply: false,
      userId,
      now: new Date("2026-07-16T03:00:00.000Z"),
    });
    expect(preview).toMatchObject({ detached: 1, deleted: 1 });

    await cleanupRecurringTaskCopies({
      apply: true,
      userId,
      now: new Date("2026-07-16T03:00:00.000Z"),
    });
    const remaining = await getDb()
      .select()
      .from(tasks)
      .where(inArray(tasks.id, [
        current.id,
        blockedFuture.id,
        removableFuture.id,
        completed.id,
      ]));
    expect(remaining.find((task) => task.id === current.id)?.seriesId).toBe(series.id);
    expect(remaining.find((task) => task.id === blockedFuture.id)).toMatchObject({
      seriesId: null,
      seriesOccurrenceAt: null,
    });
    expect(remaining.some((task) => task.id === removableFuture.id)).toBe(false);
    expect(remaining.find((task) => task.id === completed.id)).toMatchObject({
      status: "done",
      seriesId: series.id,
    });
    expect(await listTasks(userId, {
      view: "completed",
      completedOn: "2026-07-15",
      limit: 100,
    }, new Date("2026-07-16T03:00:00.000Z"))).toEqual([
      expect.objectContaining({
        id: completed.id,
        status: "done",
        seriesId: series.id,
      }),
    ]);
  });

  it("keeps a daily inbox task out of Today until it is classified", async () => {
    const [owner] = await getDb()
      .insert(users)
      .values({
        email: `task-today-${randomUUID()}@life-os.local`,
        timeZone: "Asia/Seoul",
      })
      .returning();
    const title = `오늘반복-${randomUUID()}`;

    try {
      const root = await createTask(owner.id, {
        title,
        status: "inbox",
        priority: 0,
        tagIds: [],
      });
      await createRecurringSeries(owner.id, {
        sourceTaskId: root.id,
        frequency: "daily",
        startsOn: "2026-07-22",
        timeZone: "Asia/Seoul",
      }, "Asia/Seoul");

      const todayTasks = await listTasks(owner.id, {
        view: "today",
        query: title,
        limit: 10,
      }, new Date("2026-07-22T03:00:00.000Z"));

      expect(todayTasks).toEqual([]);
      const [storedRoot] = await getDb()
        .select()
        .from(tasks)
        .where(eq(tasks.id, root.id));
      expect(storedRoot).toMatchObject({
        id: root.id,
        status: "inbox",
        plannedOn: "2026-07-22",
        seriesId: expect.any(String),
      });
    } finally {
      await getDb().delete(users).where(eq(users.id, owner.id));
    }
  });

  it("plans the first weekly occurrence on the next selected weekday", async () => {
    const root = await createTask(userId, {
      title: `요일반복-${randomUUID()}`,
      status: "active",
      priority: 0,
      tagIds: [],
    });

    const { series } = await createRecurringSeries(userId, {
      sourceTaskId: root.id,
      frequency: "weekly",
      interval: 2,
      weekdays: ["MO"],
      startsOn: "2026-07-22",
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");
    const [attached] = await getDb()
      .select()
      .from(tasks)
      .where(eq(tasks.id, root.id));

    expect(series.rrule).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO");
    expect(attached).toMatchObject({
      plannedOn: "2026-07-27",
      seriesOccurrenceAt: new Date("2026-07-27T00:00:00.000Z"),
    });
    expect(series.nextOccurrenceAt).toEqual(
      new Date("2026-08-10T00:00:00.000Z"),
    );
    await expect(listTasks(userId, {
      view: "all",
      query: root.title,
      limit: 10,
    }, new Date("2026-07-22T03:00:00.000Z"))).resolves.toEqual([
      expect.objectContaining({
        id: root.id,
        recurrenceSchedule: "격주 월",
      }),
    ]);
  });
});

function template(title: string): TaskSeriesTemplateNode {
  return {
    title,
    notes: null,
    status: "active",
    areaId: null,
    projectId: null,
    tagIds: [],
    priority: 0,
    durationMinutes: null,
    waitingFor: null,
    dueOffsetDays: null,
    children: [],
  };
}

function recurringRoot(
  ownerId: string,
  seriesId: string,
  title: string,
  plannedOn: string,
  status: "active" | "done",
) {
  const seriesOccurrenceAt = new Date(`${plannedOn}T00:00:00.000Z`);
  return {
    userId: ownerId,
    seriesId,
    seriesOccurrenceAt,
    title,
    status,
    plannedOn,
    completedAt: status === "done" ? seriesOccurrenceAt : null,
  };
}

function openRoots(seriesId: string) {
  return getDb()
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.seriesId, seriesId),
        isNull(tasks.parentTaskId),
        isNull(tasks.deletedAt),
        notInArray(tasks.status, ["done", "canceled", "skipped"]),
      ),
    );
}
