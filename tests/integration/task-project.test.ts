import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { tags, taskSeries, taskTags, tasks, users } from "@/db/schema";
import {
  createArea,
  createProject,
  createTask,
  getProjectDetail,
  getTaskDetail,
  hardDeleteTask,
  listProjects,
  listSchedulableTasks,
  listTodayTaskOverview,
  listTasks,
  reorderTasks,
  softDeleteProject,
  softDeleteTask,
  softDeleteTasksBulk,
  updateProject,
  updateTask,
  updateTasksBulk,
} from "@/modules/tasks/repository";
import {
  createRecurringSeries,
  deactivateRecurringSeries,
  rolloverRecurringTasks,
} from "@/modules/tasks/recurrence";
import { updateProjectSchema } from "@/modules/tasks/schemas";

let ownerId: string;
let strangerId: string;

beforeAll(async () => {
  const rows = await getDb()
    .insert(users)
    .values([
      { email: `task-owner-${randomUUID()}@life-os.local` },
      { email: `task-stranger-${randomUUID()}@life-os.local` },
    ])
    .returning();
  ownerId = rows[0].id;
  strangerId = rows[1].id;
});

afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, ownerId));
  await getDb().delete(users).where(eq(users.id, strangerId));
  await getPool().end();
});

describe("task and project persistence", () => {
  it("inherits project, area, and the default due date when assigning a parent task", async () => {
    const parentArea = await createArea(ownerId, {
      name: `상위 영역-${randomUUID()}`,
      color: "#7c3aed",
    });
    const previousArea = await createArea(ownerId, {
      name: `기존 영역-${randomUUID()}`,
      color: "#64748b",
    });
    const parentProject = await createProject(ownerId, {
      name: `상위 프로젝트-${randomUUID()}`,
      areaId: parentArea.id,
      color: "#2563eb",
      reviewIntervalDays: 7,
    });
    const previousProject = await createProject(ownerId, {
      name: `기존 프로젝트-${randomUUID()}`,
      areaId: previousArea.id,
      color: "#64748b",
      reviewIntervalDays: 7,
    });
    const parent = await createTask(ownerId, {
      title: "분류를 물려줄 상위 작업",
      status: "active",
      priority: 0,
      areaId: parentArea.id,
      projectId: parentProject.id,
      dueOn: "2026-08-12",
      tagIds: [],
    });

    const createdChild = await createTask(ownerId, {
      title: "생성하면서 연결한 하위 작업",
      status: "active",
      priority: 0,
      areaId: previousArea.id,
      projectId: previousProject.id,
      parentTaskId: parent.id,
      tagIds: [],
    });
    expect(createdChild).toMatchObject({
      parentTaskId: parent.id,
      areaId: parentArea.id,
      projectId: parentProject.id,
      dueOn: "2026-08-12",
    });

    const explicitlyDatedChild = await createTask(ownerId, {
      title: "별도 마감일을 지정한 하위 작업",
      status: "active",
      priority: 0,
      parentTaskId: parent.id,
      dueOn: "2026-08-15",
      tagIds: [],
    });
    expect(explicitlyDatedChild.dueOn).toBe("2026-08-15");

    const child = await createTask(ownerId, {
      title: "나중에 연결할 작업",
      status: "active",
      priority: 0,
      areaId: previousArea.id,
      projectId: previousProject.id,
      tagIds: [],
    });
    const grandchild = await createTask(ownerId, {
      title: "분류가 함께 이동할 하위 작업",
      status: "active",
      priority: 0,
      parentTaskId: child.id,
      tagIds: [],
    });

    await expect(updateTask(ownerId, child.id, {
      parentTaskId: parent.id,
      areaId: previousArea.id,
      projectId: previousProject.id,
    })).resolves.toMatchObject({
      id: child.id,
      parentTaskId: parent.id,
      areaId: parentArea.id,
      projectId: parentProject.id,
    });
    await expect(getTaskDetail(ownerId, grandchild.id)).resolves.toMatchObject({
      areaId: parentArea.id,
      projectId: parentProject.id,
    });
  });

  it("includes only unscheduled active work in the Today list", async () => {
    const marker = `오늘 미지정-${randomUUID()}`;
    const active = await createTask(ownerId, {
      title: `${marker}-진행`,
      status: "active",
      priority: 0,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-인박스`,
      status: "inbox",
      priority: 0,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-오늘 계획 인박스`,
      status: "inbox",
      priority: 0,
      plannedOn: "2026-07-30",
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-오늘 마감 인박스`,
      status: "inbox",
      priority: 0,
      dueOn: "2026-07-30",
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-대기`,
      status: "waiting",
      priority: 0,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-언젠가`,
      status: "someday",
      priority: 0,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-미래`,
      status: "active",
      priority: 0,
      plannedOn: "2026-08-01",
      tagIds: [],
    });

    const todayTasks = await listTasks(ownerId, {
      view: "today",
      query: marker,
      limit: 20,
    }, new Date("2026-07-30T03:00:00.000Z"));

    expect(todayTasks.map((task) => task.id)).toEqual([active.id]);
  });

  it("describes Today and inbox task hierarchy including hidden descendants", async () => {
    const marker = `Today 인박스 계층-${randomUUID()}`;
    const parent = await createTask(ownerId, {
      title: `${marker}-상위`,
      status: "inbox",
      priority: 4,
      tagIds: [],
    });
    const child = await createTask(ownerId, {
      title: `${marker}-하위`,
      status: "inbox",
      priority: 4,
      parentTaskId: parent.id,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-숨은 손자`,
      status: "active",
      priority: 0,
      parentTaskId: child.id,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-이미 완료된 하위`,
      status: "done",
      priority: 0,
      parentTaskId: parent.id,
      tagIds: [],
    });
    const todayParent = await createTask(ownerId, {
      title: `${marker}-Today 상위`,
      status: "active",
      priority: 4,
      plannedOn: "2026-08-13",
      tagIds: [],
    });
    const todayChild = await createTask(ownerId, {
      title: `${marker}-Today 하위`,
      status: "active",
      priority: 4,
      plannedOn: "2026-08-13",
      parentTaskId: todayParent.id,
      tagIds: [],
    });
    await createTask(ownerId, {
      title: `${marker}-Today 목록 밖 손자`,
      status: "active",
      priority: 0,
      plannedOn: "2026-08-14",
      parentTaskId: todayChild.id,
      tagIds: [],
    });

    const overview = await listTodayTaskOverview(
      ownerId,
      "2026-08-13",
      "Asia/Seoul",
      new Date("2026-08-13T03:00:00.000Z"),
    );

    expect(overview.inboxTasks.map((task) => task.id))
      .toEqual(expect.arrayContaining([parent.id, child.id]));
    expect(overview.inboxTaskHierarchy[parent.id]).toEqual({
      parentTitle: null,
      completionDescendantCount: 2,
    });
    expect(overview.inboxTaskHierarchy[child.id]).toEqual({
      parentTitle: parent.title,
      completionDescendantCount: 1,
    });
    expect(overview.todayTasks.map((task) => task.id))
      .toEqual(expect.arrayContaining([todayParent.id, todayChild.id]));
    expect(overview.todayTaskHierarchy[todayParent.id]).toEqual({
      parentTitle: null,
      completionDescendantCount: 2,
    });
    expect(overview.todayTaskHierarchy[todayChild.id]).toEqual({
      parentTitle: todayParent.title,
      completionDescendantCount: 1,
    });
  });

  it("returns only open root tasks as calendar scheduling candidates", async () => {
    const open = await createTask(ownerId, {
      title: "배치 가능한 작업",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const done = await createTask(ownerId, {
      title: "완료된 배치 제외 작업",
      status: "done",
      priority: 0,
      tagIds: [],
    });
    const [skipped] = await getDb()
      .insert(tasks)
      .values({
        userId: ownerId,
        title: "건너뛴 배치 제외 작업",
        status: "skipped",
        priority: 0,
      })
      .returning();

    const candidates = await listSchedulableTasks(ownerId, 100);
    expect(candidates.map((task) => task.id)).toContain(open.id);
    expect(candidates.map((task) => task.id)).not.toContain(done.id);
    expect(candidates.map((task) => task.id)).not.toContain(skipped.id);
    expect(await listSchedulableTasks(ownerId, 1)).toHaveLength(1);
  });

  it("completes a someday task directly", async () => {
    const task = await createTask(ownerId, {
      title: `언젠가 완료-${randomUUID()}`,
      status: "someday",
      priority: 0,
      tagIds: [],
    });

    await expect(updateTask(ownerId, task.id, { status: "done" })).resolves.toMatchObject({
      id: task.id,
      status: "done",
      completedAt: expect.any(Date),
    });
  });

  it("preserves completion time when the same done status is saved again", async () => {
    const task = await createTask(ownerId, {
      title: `완료 시각 보존-${randomUUID()}`,
      status: "done",
      priority: 0,
      tagIds: [],
    });
    const completedAt = new Date("2026-08-01T03:04:05.000Z");
    await getDb()
      .update(tasks)
      .set({ completedAt })
      .where(eq(tasks.id, task.id));

    await expect(updateTask(ownerId, task.id, {
      title: "완료 시각을 유지할 작업",
      status: "done",
    })).resolves.toMatchObject({
      title: "완료 시각을 유지할 작업",
      status: "done",
      completedAt,
    });
  });

  it("returns task detail relations and keeps the parent open in project progress", async () => {
    const project = await createProject(ownerId, {
      name: "통합 테스트 프로젝트",
      color: "#7c3aed",
      icon: "code",
      reviewIntervalDays: 30,
    });
    const parent = await createTask(ownerId, {
      title: "상위 작업",
      status: "active",
      priority: 1,
      projectId: project.id,
      tagIds: [],
    });
    const child = await createTask(ownerId, {
      title: "하위 작업",
      status: "active",
      priority: 0,
      projectId: project.id,
      parentTaskId: parent.id,
      tagIds: [],
    });
    const [tag] = await getDb()
      .insert(tags)
      .values({ userId: ownerId, name: `태그-${randomUUID()}`, color: "#64748b" })
      .returning();
    await getDb().insert(taskTags).values({ taskId: parent.id, tagId: tag.id });
    await updateTask(ownerId, child.id, { status: "done" });

    const detail = await getTaskDetail(ownerId, parent.id);
    expect(detail).toMatchObject({ status: "active" });
    expect(detail.tags).toEqual([expect.objectContaining({ id: tag.id })]);
    expect(detail.children).toEqual([expect.objectContaining({ id: child.id, status: "done" })]);

    const summary = (await listProjects(ownerId)).find((item) => item.id === project.id);
    expect(summary).toMatchObject({ icon: "code", totalTaskCount: 2, completedTaskCount: 1, openTaskCount: 1 });

    const reviewed = await updateProject(
      ownerId,
      project.id,
      updateProjectSchema.parse({ reviewed: true, icon: "target" }),
    );
    expect(reviewed.lastReviewedAt).toBeInstanceOf(Date);
    expect(reviewed).toMatchObject({ color: "#7c3aed", icon: "target", reviewIntervalDays: 30 });
  });

  it("scopes project detail aggregation in SQL and keeps full counts beyond the task limit", async () => {
    const project = await createProject(ownerId, {
      name: `범위가 제한된 프로젝트-${randomUUID()}`,
      color: "#2563eb",
      reviewIntervalDays: 7,
    });
    const empty = await createProject(ownerId, {
      name: `비어 있는 프로젝트-${randomUUID()}`,
      color: "#64748b",
      reviewIntervalDays: 7,
    });
    await getDb().insert(tasks).values([
      ...Array.from({ length: 201 }, (_, index) => ({
        userId: ownerId,
        projectId: project.id,
        title: `진행 중 ${index}`,
        status: "active" as const,
        priority: 4,
      })),
      { userId: ownerId, projectId: project.id, title: "완료", status: "done" },
      { userId: ownerId, projectId: project.id, title: "취소", status: "canceled" },
      { userId: ownerId, projectId: project.id, title: "휴지통", deletedAt: new Date() },
    ]);

    const querySpy = vi.spyOn(getPool(), "query");
    try {
      const detail = await getProjectDetail(ownerId, project.id);
      const { tasks: taskRows, taskPage, ...summary } = detail;
      expect(detail).toMatchObject({
        id: project.id,
        completedTaskCount: 1,
        totalTaskCount: 203,
        openTaskCount: 201,
      });
      expect(taskRows).toHaveLength(50);
      expect(taskPage).toMatchObject({ total: 203, pageCount: 5, page: 1 });
      expect((await getProjectDetail(ownerId, project.id, { page: 5 })).tasks).toHaveLength(3);
      expect(taskRows.every((task) => task.projectId === project.id && !task.deletedAt)).toBe(true);

      const queryCalls: readonly (readonly unknown[])[] = querySpy.mock.calls;
      const projectQuery = queryCalls.find(([query]) =>
        typeof query === "object" && query !== null && "text" in query &&
        typeof query.text === "string" && query.text.includes('from "projects"'),
      );
      expect(projectQuery?.[0]).toMatchObject({
        text: expect.stringContaining('"projects"."id" = $2'),
      });
      expect(projectQuery?.[1]).toEqual([ownerId, project.id, 1]);
      expect((await listProjects(ownerId)).find((item) => item.id === project.id)).toEqual(summary);
    } finally {
      querySpy.mockRestore();
    }

    expect(await getProjectDetail(ownerId, empty.id)).toMatchObject({
      id: empty.id,
      completedTaskCount: 0,
      totalTaskCount: 0,
      openTaskCount: 0,
      tasks: [],
    });
    await expect(getProjectDetail(strangerId, project.id)).rejects.toMatchObject({
      status: 404,
      code: "PROJECT_NOT_FOUND",
    });
    for (const missingId of [randomUUID(), "not-a-uuid", ""]) {
      await expect(getProjectDetail(ownerId, missingId)).rejects.toMatchObject({
        status: 404,
        code: "PROJECT_NOT_FOUND",
      });
    }
    await softDeleteProject(ownerId, empty.id);
    await expect(getProjectDetail(ownerId, empty.id)).rejects.toMatchObject({
      status: 404,
      code: "PROJECT_NOT_FOUND",
    });
  });

  it("rejects cross-user bulk updates and permanently deletes only trashed tasks", async () => {
    const task = await createTask(ownerId, {
      title: "소유권 테스트",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    await expect(updateTasksBulk(strangerId, [task.id], { status: "done" })).rejects.toMatchObject({
      status: 404,
    });
    await expect(hardDeleteTask(ownerId, task.id)).rejects.toMatchObject({ status: 404 });
    await softDeleteTask(ownerId, task.id);
    expect(await hardDeleteTask(ownerId, task.id)).toEqual({ id: task.id });
    await expect(getTaskDetail(ownerId, task.id)).rejects.toMatchObject({ status: 404 });
  });

  it("moves bulk selections to trash atomically", async () => {
    const first = await createTask(ownerId, {
      title: "일괄 삭제 1",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const second = await createTask(ownerId, {
      title: "일괄 삭제 2",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const foreign = await createTask(strangerId, {
      title: "다른 사용자 작업",
      status: "active",
      priority: 0,
      tagIds: [],
    });

    await expect(
      softDeleteTasksBulk(ownerId, [first.id, foreign.id]),
    ).rejects.toMatchObject({ status: 404 });
    await expect(getTaskDetail(ownerId, first.id))
      .resolves.toMatchObject({ id: first.id, deletedAt: null });

    expect(new Set(await softDeleteTasksBulk(ownerId, [first.id, second.id])))
      .toEqual(new Set([first.id, second.id]));
    await expect(getTaskDetail(ownerId, first.id))
      .resolves.toMatchObject({ id: first.id, deletedAt: expect.any(Date) });
    await expect(getTaskDetail(ownerId, second.id))
      .resolves.toMatchObject({ id: second.id, deletedAt: expect.any(Date) });
  });

  it("keeps trashed recurring roots from reappearing when bulk deletion stops their series", async () => {
    const project = await createProject(ownerId, {
      name: `반복 일괄 삭제-${randomUUID()}`,
      color: "#2563eb",
      reviewIntervalDays: 7,
    });
    const root = await createTask(ownerId, {
      title: "반복 루트",
      status: "active",
      priority: 0,
      projectId: project.id,
      tagIds: [],
    });
    const child = await createTask(ownerId, {
      title: "반복 하위 작업",
      status: "active",
      priority: 0,
      parentTaskId: root.id,
      tagIds: [],
    });
    await createRecurringSeries(ownerId, {
      sourceTaskId: root.id,
      frequency: "daily",
      startsOn: "2026-10-19",
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");

    await expect(softDeleteTasksBulk(ownerId, [root.id], {
      hierarchyConfirmed: false,
      stopRecurring: true,
    })).rejects.toMatchObject({ code: "HIERARCHY_CONFIRMATION_REQUIRED" });
    await expect(softDeleteTasksBulk(ownerId, [root.id, randomUUID()], {
      hierarchyConfirmed: true,
      stopRecurring: true,
    })).rejects.toMatchObject({ status: 404 });
    expect(await getTaskDetail(ownerId, root.id)).toMatchObject({
      deletedAt: null,
      series: { isActive: true },
    });

    expect(new Set(await softDeleteTasksBulk(ownerId, [root.id, child.id], {
      hierarchyConfirmed: true,
      stopRecurring: true,
    }))).toEqual(new Set([root.id, child.id]));
    const generation = await rolloverRecurringTasks(ownerId, new Date("2026-10-19T12:00:00+09:00"));
    expect(generation.created).toBe(0);
    expect((await getProjectDetail(ownerId, project.id)).tasks).toEqual([]);
    expect(await getTaskDetail(ownerId, root.id)).toMatchObject({
      deletedAt: expect.any(Date),
      series: { isActive: false, nextOccurrenceAt: null },
    });
    await updateTask(ownerId, root.id, { restore: true }, { hierarchyConfirmed: true });
    expect(await getTaskDetail(ownerId, root.id)).toMatchObject({ deletedAt: null, series: { isActive: false } });
    expect(await getTaskDetail(ownerId, child.id)).toMatchObject({ deletedAt: null });
  });

  it("preserves recurrence for unselected roots, subtask-only deletion, and occurrence-only deletion", async () => {
    const root = await createTask(ownerId, { title: "유지할 반복", status: "active", priority: 0, tagIds: [] });
    const child = await createTask(ownerId, { title: "삭제할 하위 작업", status: "active", priority: 0, parentTaskId: root.id, tagIds: [] });
    const { series } = await createRecurringSeries(ownerId, {
      sourceTaskId: root.id, frequency: "daily", startsOn: "2026-10-19", timeZone: "Asia/Seoul",
    }, "Asia/Seoul");
    await expect(softDeleteTasksBulk(strangerId, [root.id], {
      stopRecurring: true,
    })).rejects.toMatchObject({ status: 404 });
    await softDeleteTasksBulk(ownerId, [child.id], { stopRecurring: true });
    expect(await getTaskDetail(ownerId, root.id)).toMatchObject({ deletedAt: null, series: { isActive: true } });

    await softDeleteTasksBulk(ownerId, [root.id]);
    const generation = await rolloverRecurringTasks(ownerId, new Date("2026-10-19T12:00:00+09:00"), series.id);
    expect(generation.created).toBe(1);
    expect(await getTaskDetail(ownerId, root.id)).toMatchObject({ deletedAt: expect.any(Date), series: { isActive: true } });
  });

  it("serializes bulk recurrence stopping against rollover and preserves an unselected series", async () => {
    const fixtures = [];
    const now = new Date("2026-10-19T12:00:00+09:00");
    for (let index = 0; index < 3; index += 1) {
      const root = await createTask(ownerId, { title: `동시 삭제 ${index}`, status: "active", priority: 0, tagIds: [] });
      const { series } = await createRecurringSeries(ownerId, {
        sourceTaskId: root.id, frequency: "daily", startsOn: "2026-10-19", timeZone: "Asia/Seoul",
      }, "Asia/Seoul");
      // Force rollover to enter its locked repair path even with an open root.
      await getDb().update(taskSeries).set({ generatedThrough: now }).where(eq(taskSeries.id, series.id));
      fixtures.push({ root, series });
    }
    const holder = await getPool().connect();
    let work: Promise<unknown> | undefined;
    let transactionOpen = false;
    try {
      await holder.query("begin");
      transactionOpen = true;
      const lockedSeriesId = fixtures.slice(0, 2).map(({ series }) => series.id).sort()[0];
      await holder.query("select pg_advisory_xact_lock(hashtext($1))", [lockedSeriesId]);
      const { rows: [{ pid }] } = await holder.query<{ pid: number }>("select pg_backend_pid() as pid");
      work = Promise.all([
        ...fixtures.map(({ series }) => rolloverRecurringTasks(ownerId, now, series.id)),
        softDeleteTasksBulk(ownerId, [fixtures[1].root.id, fixtures[0].root.id], { stopRecurring: true }),
      ]);
      await vi.waitFor(async () => {
        const { rows: [{ blocked }] } = await getPool().query<{ blocked: number }>(
          "select count(*)::int as blocked from pg_stat_activity where $1 = any(pg_blocking_pids(pid))",
          [pid],
        );
        expect(blocked).toBeGreaterThanOrEqual(2);
      });
      for (const { root } of fixtures) {
        expect(await getTaskDetail(ownerId, root.id)).toMatchObject({ deletedAt: null, series: { isActive: true } });
      }
      await holder.query("commit");
      transactionOpen = false;
      await work;
    } finally {
      if (transactionOpen) await holder.query("rollback");
      holder.release();
      await work?.catch(() => undefined);
    }

    for (const [index, { root, series }] of fixtures.entries()) {
      expect(await getTaskDetail(ownerId, root.id)).toMatchObject({
        deletedAt: index < 2 ? expect.any(Date) : null,
        series: { isActive: index === 2 },
      });
      expect((await rolloverRecurringTasks(ownerId, now, series.id)).created).toBe(0);
    }
  });

  it("requires confirmation, supports reopening only the parent, and cascades destructive actions", async () => {
    const parent = await createTask(ownerId, {
      title: `계층 처리-${randomUUID()}`,
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const child = await createTask(ownerId, {
      title: "계층 처리 하위",
      status: "active",
      priority: 0,
      parentTaskId: parent.id,
      tagIds: [],
    });
    const grandchild = await createTask(ownerId, {
      title: "계층 처리 손자",
      status: "active",
      priority: 0,
      parentTaskId: child.id,
      tagIds: [],
    });

    await expect(updateTask(ownerId, parent.id, { status: "done" }, {
      hierarchyConfirmed: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.objectContaining({ descendantCount: 2, nextStatus: "done" }),
    });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({ status: "active" });

    await updateTask(ownerId, parent.id, { status: "done" }, { hierarchyConfirmed: true });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({ status: "done" });
    await expect(getTaskDetail(ownerId, grandchild.id)).resolves.toMatchObject({ status: "done" });

    await expect(updateTask(ownerId, parent.id, { status: "active" }, {
      hierarchyConfirmed: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.objectContaining({
        descendantCount: 2,
        nextStatus: "active",
        allowSelfOnly: true,
      }),
    });
    await updateTask(ownerId, parent.id, { status: "active" }, {
      hierarchyConfirmed: true,
      cascadeDescendants: false,
    });
    await expect(getTaskDetail(ownerId, parent.id)).resolves.toMatchObject({ status: "active" });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({ status: "done" });
    await expect(getTaskDetail(ownerId, grandchild.id)).resolves.toMatchObject({ status: "done" });

    const destination = await createProject(ownerId, {
      name: `계층 이동-${randomUUID()}`,
      color: "#2563eb",
      reviewIntervalDays: 7,
    });
    await expect(updateTask(ownerId, parent.id, { projectId: destination.id }, {
      hierarchyConfirmed: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.objectContaining({ descendantCount: 2, action: "move" }),
    });
    await updateTask(ownerId, parent.id, { projectId: destination.id }, {
      hierarchyConfirmed: true,
    });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({
      projectId: destination.id,
    });
    await expect(getTaskDetail(ownerId, grandchild.id)).resolves.toMatchObject({
      projectId: destination.id,
    });

    await expect(softDeleteTask(ownerId, parent.id, {
      hierarchyConfirmed: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.objectContaining({ descendantCount: 2, action: "trash" }),
    });
    await softDeleteTask(ownerId, parent.id, { hierarchyConfirmed: true });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({
      deletedAt: expect.any(Date),
    });
    await expect(getTaskDetail(ownerId, grandchild.id)).resolves.toMatchObject({
      deletedAt: expect.any(Date),
    });

    await expect(updateTask(ownerId, parent.id, { restore: true }, {
      hierarchyConfirmed: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.objectContaining({ descendantCount: 2, action: "restore" }),
    });
    await updateTask(ownerId, parent.id, { restore: true }, { hierarchyConfirmed: true });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({ deletedAt: null });
    await expect(getTaskDetail(ownerId, grandchild.id)).resolves.toMatchObject({ deletedAt: null });

    await softDeleteTask(ownerId, parent.id);
    await expect(hardDeleteTask(ownerId, parent.id, {
      hierarchyConfirmed: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.objectContaining({ descendantCount: 2, action: "delete" }),
    });
    await expect(hardDeleteTask(ownerId, parent.id, {
      hierarchyConfirmed: true,
    })).resolves.toEqual({ id: parent.id });
    await expect(getTaskDetail(ownerId, child.id)).rejects.toMatchObject({ status: 404 });
    await expect(getTaskDetail(ownerId, grandchild.id)).rejects.toMatchObject({ status: 404 });
  });

  it("does not allow a non-completed parent to bypass descendant status changes", async () => {
    const parent = await createTask(ownerId, {
      title: `미완료 계층 처리-${randomUUID()}`,
      status: "inbox",
      priority: 0,
      tagIds: [],
    });
    const child = await createTask(ownerId, {
      title: "미완료 계층 처리 하위",
      status: "inbox",
      priority: 0,
      parentTaskId: parent.id,
      tagIds: [],
    });

    await expect(updateTask(ownerId, parent.id, { status: "active" }, {
      hierarchyConfirmed: true,
      cascadeDescendants: false,
    })).rejects.toMatchObject({
      code: "HIERARCHY_CONFIRMATION_REQUIRED",
      details: expect.not.objectContaining({ allowSelfOnly: true }),
    });
    await expect(getTaskDetail(ownerId, parent.id)).resolves.toMatchObject({ status: "inbox" });
    await expect(getTaskDetail(ownerId, child.id)).resolves.toMatchObject({ status: "inbox" });
  });

  it("blocks newly assigned task dates before the configured minimum", async () => {
    const minimumDate = "2026-07-27";
    const overdue = await createTask(ownerId, {
      title: "기존 연체 작업",
      status: "inbox",
      priority: 0,
      tagIds: [],
      plannedOn: "2026-07-20",
      dueOn: "2026-07-21",
    });

    await expect(createTask(ownerId, {
      title: "과거 계획일 작업",
      status: "inbox",
      priority: 0,
      tagIds: [],
      plannedOn: "2026-07-26",
    }, { minimumDate })).rejects.toMatchObject({
      code: "TASK_DATE_IN_PAST",
      message: "계획일은 오늘 이전 날짜로 지정할 수 없습니다.",
    });
    await expect(createTask(ownerId, {
      title: "과거 마감일 작업",
      status: "inbox",
      priority: 0,
      tagIds: [],
      dueOn: "2026-07-26",
    }, { minimumDate })).rejects.toMatchObject({
      code: "TASK_DATE_IN_PAST",
      message: "마감일은 오늘 이전 날짜로 지정할 수 없습니다.",
    });

    await expect(updateTask(ownerId, overdue.id, {
      title: "기존 연체 작업 수정",
      plannedOn: "2026-07-20",
      dueOn: "2026-07-21",
    }, { minimumDate })).resolves.toMatchObject({
      title: "기존 연체 작업 수정",
      plannedOn: "2026-07-20",
      dueOn: "2026-07-21",
    });
    await expect(updateTask(ownerId, overdue.id, {
      plannedOn: "2026-07-22",
    }, { minimumDate })).rejects.toMatchObject({
      code: "TASK_DATE_IN_PAST",
    });
    await expect(updateTasksBulk(ownerId, [overdue.id], {
      dueOn: "2026-07-22",
    }, { minimumDate })).rejects.toMatchObject({
      code: "TASK_DATE_IN_PAST",
    });

    await expect(updateTask(ownerId, overdue.id, {
      plannedOn: minimumDate,
      dueOn: minimumDate,
    }, { minimumDate })).resolves.toMatchObject({
      plannedOn: minimumDate,
      dueOn: minimumDate,
    });
  });

  it("persists an owned task order and rejects cross-user reorder requests", async () => {
    const first = await createTask(ownerId, {
      title: "순서 테스트 1",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const second = await createTask(ownerId, {
      title: "순서 테스트 2",
      status: "active",
      priority: 0,
      tagIds: [],
    });

    expect(await reorderTasks(ownerId, [second.id, first.id])).toEqual([second.id, first.id]);
    expect(await getTaskDetail(ownerId, second.id)).toMatchObject({ position: 0 });
    expect(await getTaskDetail(ownerId, first.id)).toMatchObject({ position: 1 });
    await expect(reorderTasks(strangerId, [first.id])).rejects.toMatchObject({ status: 404 });
  });

  it("detaches tasks when a project is deleted", async () => {
    const project = await createProject(ownerId, {
      name: `삭제 테스트-${randomUUID()}`,
      color: "#2563eb",
      reviewIntervalDays: 7,
    });
    const task = await createTask(ownerId, {
      title: "프로젝트 연결 유지 테스트",
      status: "active",
      priority: 0,
      projectId: project.id,
      tagIds: [],
    });
    await softDeleteProject(ownerId, project.id);
    expect(await getTaskDetail(ownerId, task.id)).toMatchObject({
      projectId: null,
      projectName: null,
    });
  });

  it("deactivates only the owner's recurring series", async () => {
    const source = await createTask(ownerId, {
      title: "반복 테스트",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const { series } = await createRecurringSeries(ownerId, {
      sourceTaskId: source.id,
      frequency: "weekly",
      startsOn: "2026-07-14",
      timeZone: "Asia/Seoul",
    }, "Asia/Seoul");
    await expect(deactivateRecurringSeries(strangerId, series.id)).rejects.toMatchObject({
      status: 404,
    });
    expect((await deactivateRecurringSeries(ownerId, series.id)).series).toMatchObject({
      isActive: false,
    });
  });

  it("rejects a parent that is only reachable through a trashed descendant", async () => {
    const root = await createTask(ownerId, {
      title: "순환 루트",
      status: "active",
      priority: 0,
      tagIds: [],
    });
    const middle = await createTask(ownerId, {
      title: "휴지통으로 보낼 중간 작업",
      status: "active",
      priority: 0,
      parentTaskId: root.id,
      tagIds: [],
    });
    const leaf = await createTask(ownerId, {
      title: "먼저 복원할 하위 작업",
      status: "active",
      priority: 0,
      parentTaskId: middle.id,
      tagIds: [],
    });

    await softDeleteTask(ownerId, middle.id, { hierarchyConfirmed: true });
    await updateTask(ownerId, leaf.id, { restore: true });

    // `middle` is still in the trash, so an active-only descendant walk cannot see that
    // `leaf` sits underneath `root`.
    await expect(
      updateTask(ownerId, root.id, { parentTaskId: leaf.id }),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_PARENT_TASK" });
    await expect(getTaskDetail(ownerId, root.id)).resolves.toMatchObject({
      parentTaskId: null,
    });
  });
});
