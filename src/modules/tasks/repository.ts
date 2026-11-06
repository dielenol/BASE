import "server-only";

import { addDays, format, parseISO } from "date-fns";
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";

import { getDb, getPool, withReadSnapshot } from "@/db/client";
import {
  areas,
  projects,
  tags,
  taskSeries,
  taskCreationRequests,
  taskTags,
  tasks,
  users,
} from "@/db/schema";
import { sha256 } from "@/lib/crypto";
import { PublicHttpError } from "@/lib/errors";
import { startOfZonedDay } from "@/lib/time-zone";
import { withWorkReminderTransaction, type WorkReminderSync } from "@/modules/notifications/repository";
import { paginateTaskBranches } from "@/modules/tasks/pagination";
import { buildTaskChildren } from "@/modules/tasks/task-children";
import { canTransitionTask, getDateKey, getUpcomingDateKey, taskCompletionPatch } from "@/modules/tasks/domain";
import {
  advanceRecurringSeries,
  prepareRecurringOccurrenceReopen,
  stopRecurringSeriesInTransaction,
} from "@/modules/tasks/recurrence";
import { ensureRecurringTasksPrepared } from "@/modules/tasks/read-preparation";
import {
  formatRecurrenceSchedule,
  getCarryoverDays,
} from "@/modules/tasks/recurrence-schedule";
import {
  HIERARCHY_CONFIRMATION_ERROR_CODE,
  HIERARCHY_CONFIRMATION_KIND,
  type TaskHierarchyAction,
  type TaskHierarchyContext,
} from "@/modules/tasks/hierarchy";
import type { ProjectIconName } from "@/modules/tasks/project-icons";
import type {
  CreateTaskInput,
  UpdateProjectInput,
  UpdateTaskInput,
} from "@/modules/tasks/schemas";
import type {
  TaskDetailChild,
  TaskEditorPayload,
  TaskStatus,
  TaskSummary,
  TodayTaskSummary,
} from "@/modules/tasks/types";

type RepositoryTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];

type TaskWriteOptions = {
  minimumDate?: string;
  hierarchyConfirmed?: boolean;
  cascadeDescendants?: boolean;
};

export type ListTasksInput = {
  view: "inbox" | "today" | "upcoming" | "waiting" | "someday" | "routines" | "completed" | "trash" | "all";
  projectId?: string;
  query?: string;
  completedOn?: string;
  limit?: number;
  sort?: "priority" | "planned" | "due" | "created" | "title" | "completed";
  tagId?: string;
  upcomingBy?: "planned" | "due" | "either";
  range?: "7" | "30" | "all";
};

type PreparedTaskRead = {
  now: Date;
  timeZone: string;
};

const taskSummaryColumns = {
  id: tasks.id,
  title: tasks.title,
  notes: tasks.notes,
  status: sql<TaskStatus>`${tasks.status}`,
  priority: tasks.priority,
  plannedOn: tasks.plannedOn,
  dueOn: tasks.dueOn,
  durationMinutes: tasks.durationMinutes,
  waitingFor: tasks.waitingFor,
  projectId: tasks.projectId,
  projectName: projects.name,
  projectColor: projects.color,
  areaId: tasks.areaId,
  areaName: areas.name,
  parentTaskId: tasks.parentTaskId,
  seriesId: tasks.seriesId,
  seriesOccurrenceAt: tasks.seriesOccurrenceAt,
  seriesRrule: taskSeries.rrule,
  seriesStartsAt: taskSeries.startsAt,
  seriesTimeZone: taskSeries.timeZone,
  position: tasks.position,
  completedAt: tasks.completedAt,
  deletedAt: tasks.deletedAt,
  createdAt: tasks.createdAt,
};

export class TaskNotFoundError extends PublicHttpError {
  constructor() {
    super(404, "TASK_NOT_FOUND", "작업을 찾을 수 없습니다.");
    this.name = "TaskNotFoundError";
  }
}

export async function listTasks(
  userId: string,
  input: ListTasksInput,
  now = new Date(),
) {
  await ensureRecurringTasksPrepared(userId, now);
  const timeZone = await getUserTimeZone(userId);
  return listTasksPrepared(userId, input, { now, timeZone });
}

function taskReadSelection(
  userId: string,
  input: ListTasksInput,
  { now, timeZone }: PreparedTaskRead,
) {
  const today = getDateKey(now, timeZone);
  const upcoming = getUpcomingDateKey(now, input.range === "30" ? 30 : 7, timeZone);
  const conditions = [eq(tasks.userId, userId)];

  if (input.view === "trash") {
    conditions.push(isNotNull(tasks.deletedAt));
  } else {
    conditions.push(isNull(tasks.deletedAt));
  }

  if (input.view === "inbox") conditions.push(eq(tasks.status, "inbox"));
  if (input.view === "waiting") conditions.push(eq(tasks.status, "waiting"));
  if (input.view === "someday") conditions.push(eq(tasks.status, "someday"));
  if (input.view === "routines") {
    conditions.push(
      and(
        isNotNull(tasks.seriesId),
        isNull(tasks.parentTaskId),
        notInArray(tasks.status, ["done", "canceled", "skipped"]),
      )!,
    );
  }
  if (input.view === "completed") {
    conditions.push(eq(tasks.status, "done"), isNull(tasks.parentTaskId));
    if (input.completedOn) {
      const nextDateKey = format(
        addDays(parseISO(input.completedOn), 1),
        "yyyy-MM-dd",
      );
      conditions.push(
        gte(tasks.completedAt, startOfZonedDay(input.completedOn, timeZone)),
        lt(tasks.completedAt, startOfZonedDay(nextDateKey, timeZone)),
      );
    }
  }
  if (input.view === "today") {
    conditions.push(
      and(
        or(
          eq(tasks.plannedOn, today),
          lte(tasks.dueOn, today),
          and(
            eq(tasks.status, "active"),
            isNull(tasks.plannedOn),
            isNull(tasks.dueOn),
          ),
        ),
        notInArray(tasks.status, ["inbox", "done", "canceled", "skipped"]),
        or(isNull(tasks.seriesId), isNull(tasks.parentTaskId)),
      )!,
    );
  }
  if (input.view === "upcoming") {
    conditions.push(
      and(
        or(
          ...(input.upcomingBy !== "due" ? [and(gt(tasks.plannedOn, today), input.range === "all" ? undefined : lte(tasks.plannedOn, upcoming))] : []),
          ...(input.upcomingBy !== "planned" ? [and(gt(tasks.dueOn, today), input.range === "all" ? undefined : lte(tasks.dueOn, upcoming))] : []),
        ),
        notInArray(tasks.status, ["done", "canceled", "skipped"]),
        or(isNull(tasks.seriesId), isNull(tasks.parentTaskId)),
      )!,
    );
  }
  if (input.view === "all") {
    conditions.push(
      or(
        isNull(tasks.seriesId),
        notInArray(tasks.status, ["done", "canceled", "skipped"]),
      )!,
    );
  }
  if (input.projectId) conditions.push(eq(tasks.projectId, input.projectId));
  if (input.tagId) conditions.push(inArray(tasks.id, getDb().select({ id: taskTags.taskId }).from(taskTags).where(eq(taskTags.tagId, input.tagId))));
  if (input.query) {
    conditions.push(or(ilike(tasks.title, `%${input.query}%`), ilike(tasks.notes, `%${input.query}%`))!);
  }

  const sort = input.view === "completed" ? "completed" : input.sort ?? "priority";
  const orderBy = sort === "completed" ? [desc(tasks.completedAt)]
    : sort === "title" ? [asc(tasks.title)]
      : sort === "planned" ? [asc(tasks.plannedOn)]
        : sort === "due" ? [asc(tasks.dueOn)]
          : sort === "created" ? [desc(tasks.createdAt)]
            : [sql`case when ${tasks.status} = 'done' then 1 else 0 end`, desc(tasks.priority), asc(tasks.plannedOn), asc(tasks.dueOn)];
  return { conditions, orderBy: [...orderBy, desc(tasks.createdAt), asc(tasks.id)] };
}

async function listTasksPrepared(
  userId: string,
  input: ListTasksInput,
  prepared: PreparedTaskRead,
  database: ReturnType<typeof getDb> | RepositoryTransaction = getDb(),
  selectedIds?: string[],
) {
  if (selectedIds?.length === 0) return [];
  const { conditions, orderBy } = taskReadSelection(userId, input, prepared);
  const query = database
    .select(taskSummaryColumns)
    .from(tasks)
    .leftJoin(taskSeries, and(
      eq(tasks.seriesId, taskSeries.id),
      eq(taskSeries.userId, userId),
    ))
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(areas, eq(tasks.areaId, areas.id))
    .where(and(...conditions, selectedIds ? sql`${tasks.id} = any(${sql.param(selectedIds)}::uuid[])` : undefined))
    .orderBy(...orderBy);
  const rows = await (input.limit === undefined ? query : query.limit(input.limit));
  return rows.map((task) => withTaskMetadata(task, prepared.timeZone));
}

export async function listTaskPage(userId: string, input: ListTasksInput & { page?: number; pageSize?: number; includeAllIds?: boolean }, now = new Date()) {
  await ensureRecurringTasksPrepared(userId, now);
  const prepared = { now, timeZone: await getUserTimeZone(userId) };
  const pageSize = input.pageSize ?? 50;
  // Small accounts need no extra query. Reuse a bounded full projection rather
  // than adding a transaction and extra round trips to the common small read.
  const eagerLimit = Math.max(100, pageSize);
  const probe = await listTasksPrepared(userId, { ...input, limit: eagerLimit + 1 }, prepared);
  if (probe.length <= eagerLimit) {
    const page = paginateTaskBranches(probe, input.page, pageSize);
    return { ...page, allTaskIds: input.includeAllIds ? probe.map((task) => task.id) : undefined, hierarchyContext: await getTaskHierarchyContext(userId, page.tasks) };
  }
  const { conditions, orderBy } = taskReadSelection(userId, input, prepared);
  // Branch selection needs the complete hierarchy, but only the selected page
  // needs notes, joined labels and recurrence metadata. Keep both reads on one
  // snapshot so concurrent edits cannot split or move a branch between them.
  const result = await withReadSnapshot(async (tx) => {
    const identities = await tx.select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
      .from(tasks).where(and(...conditions)).orderBy(...orderBy);
    const page = paginateTaskBranches(identities, input.page, pageSize);
    const selected = await listTasksPrepared(userId, { ...input, limit: undefined }, prepared, tx, page.tasks.map((task) => task.id));
    const byId = new Map(selected.map((task) => [task.id, task]));
    return {
      ...page,
      tasks: page.tasks.map((task) => byId.get(task.id)!),
      allTaskIds: input.includeAllIds ? identities.map((task) => task.id) : undefined,
    };
  });
  return { ...result, hierarchyContext: await getTaskHierarchyContext(userId, result.tasks) };
}

export async function listSchedulableTasks(
  userId: string,
  limit?: number,
  now = new Date(),
) {
  await ensureRecurringTasksPrepared(userId, now);
  const timeZone = await getUserTimeZone(userId);
  const query = getDb()
    .select(taskSummaryColumns)
    .from(tasks)
    .leftJoin(taskSeries, and(
      eq(tasks.seriesId, taskSeries.id),
      eq(taskSeries.userId, userId),
    ))
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(areas, eq(tasks.areaId, areas.id))
    .where(
      and(
        eq(tasks.userId, userId),
        isNull(tasks.deletedAt),
        notInArray(tasks.status, ["done", "canceled", "skipped"]),
        or(isNull(tasks.seriesId), isNull(tasks.parentTaskId)),
      ),
    )
    .orderBy(
      desc(tasks.priority),
      asc(tasks.plannedOn),
      asc(tasks.dueOn),
      desc(tasks.createdAt),
    );
  const rows = await (limit === undefined ? query : query.limit(limit));
  return rows.map((task) => withTaskMetadata(task, timeZone));
}

export async function getReviewTaskCounts(userId: string) {
  await ensureRecurringTasksPrepared(userId);
  const today = getDateKey(new Date(), await getUserTimeZone(userId));
  const [counts] = await getDb()
    .select({
      inbox: sql<number>`count(*) filter (where ${tasks.status} = 'inbox')::int`,
      today: sql<number>`count(*) filter (where (${tasks.plannedOn} = ${today} or ${tasks.dueOn} <= ${today} or (${tasks.status} = 'active' and ${tasks.plannedOn} is null and ${tasks.dueOn} is null)) and ${tasks.status} not in ('inbox', 'done', 'canceled', 'skipped') and (${tasks.seriesId} is null or ${tasks.parentTaskId} is null))::int`,
      waiting: sql<number>`count(*) filter (where ${tasks.status} = 'waiting')::int`,
      someday: sql<number>`count(*) filter (where ${tasks.status} = 'someday')::int`,
    })
    .from(tasks)
    .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt)));

  return counts ?? { inbox: 0, today: 0, waiting: 0, someday: 0 };
}

export async function getTaskDetail(userId: string, taskId: string) {
  const timeZone = await getUserTimeZone(userId);
  return getTaskDetailPrepared(userId, taskId, timeZone);
}

async function getTaskDetailPrepared(
  userId: string,
  taskId: string,
  timeZone: string,
) {
  const [task] = await getDb()
    .select(taskSummaryColumns)
    .from(tasks)
    .leftJoin(taskSeries, and(
      eq(tasks.seriesId, taskSeries.id),
      eq(taskSeries.userId, userId),
    ))
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(areas, eq(tasks.areaId, areas.id))
    .where(and(eq(tasks.userId, userId), eq(tasks.id, taskId)))
    .limit(1);

  if (!task) throw new TaskNotFoundError();
  const summary = withTaskMetadata(task, timeZone);

  const [tagRows, childTasks, parentRows, seriesRows] = await Promise.all([
    getDb()
      .select({ id: tags.id, name: tags.name, color: tags.color })
      .from(taskTags)
      .innerJoin(tags, eq(taskTags.tagId, tags.id))
      .where(and(eq(taskTags.taskId, taskId), eq(tags.userId, userId)))
      .orderBy(asc(tags.name)),
    listTaskDescendantsPrepared(userId, [taskId], timeZone),
    summary.parentTaskId
      ? getDb()
          .select({ id: tasks.id, title: tasks.title })
          .from(tasks)
          .where(and(eq(tasks.userId, userId), eq(tasks.id, summary.parentTaskId)))
          .limit(1)
      : Promise.resolve([]),
    summary.seriesId
      ? getDb()
          .select()
          .from(taskSeries)
          .where(and(eq(taskSeries.userId, userId), eq(taskSeries.id, summary.seriesId)))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    ...summary,
    tags: tagRows,
    children: buildTaskChildren([taskId], childTasks)[taskId],
    parent: parentRows[0] ?? null,
    series: seriesRows[0] ?? null,
  };
}

export async function listTaskChildren(
  userId: string,
  rootTaskIds: string[],
) {
  if (rootTaskIds.length === 0) return {} as Record<string, TaskDetailChild[]>;
  const timeZone = await getUserTimeZone(userId);
  return listTaskChildrenPrepared(userId, rootTaskIds, timeZone);
}

async function listTaskChildrenPrepared(
  userId: string,
  rootTaskIds: string[],
  timeZone: string,
) {
  const summaries = await listTaskDescendantsPrepared(
    userId,
    rootTaskIds,
    timeZone,
  );
  return buildTaskChildren(rootTaskIds, summaries);
}

async function listTaskDescendantsPrepared(
  userId: string,
  rootTaskIds: string[],
  timeZone: string,
) {
  if (rootTaskIds.length === 0) return [] as TaskSummary[];
  const { rows: descendantRows } = await getPool().query<{ id: string }>(
    `with recursive task_descendants(id) as (
      select id
      from tasks
      where user_id = $1
        and parent_task_id = any($2::uuid[])
        and deleted_at is null
      union
      select child.id
      from tasks child
      inner join task_descendants parent on child.parent_task_id = parent.id
      where child.user_id = $1
        and child.deleted_at is null
    )
    select id from task_descendants`,
    [userId, rootTaskIds],
  );
  const descendantIds = descendantRows.map((row) => row.id);
  if (descendantIds.length === 0) return [] as TaskSummary[];

  const rows = await getDb()
    .select(taskSummaryColumns)
    .from(tasks)
    .leftJoin(taskSeries, and(
      eq(tasks.seriesId, taskSeries.id),
      eq(taskSeries.userId, userId),
    ))
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(areas, eq(tasks.areaId, areas.id))
    .where(and(
      eq(tasks.userId, userId),
      inArray(tasks.id, descendantIds),
      isNull(tasks.deletedAt),
    ))
    .orderBy(asc(tasks.position), asc(tasks.createdAt));
  return rows.map((task) => withTaskMetadata(task, timeZone));
}

async function getTaskHierarchyContext(
  userId: string,
  taskRows: TaskSummary[],
) {
  if (taskRows.length === 0) {
    return {} as Record<
      string,
      { parentTitle: string | null; completionDescendantCount: number }
    >;
  }
  const { rows } = await getPool().query<{
    id: string;
    parent_title: string | null;
    completion_descendant_count: number;
  }>(
    `with recursive task_descendants(root_id, id, status) as (
      select selected.id, child.id, child.status
      from tasks selected
      inner join tasks child on child.parent_task_id = selected.id
      where selected.user_id = $1
        and selected.id = any($2::uuid[])
        and child.user_id = $1
        and child.deleted_at is null
      union
      select descendants.root_id, child.id, child.status
      from tasks child
      inner join task_descendants descendants on child.parent_task_id = descendants.id
      where child.user_id = $1
        and child.deleted_at is null
    )
    select
      selected.id,
      parent.title as parent_title,
      count(descendants.id) filter (
        where descendants.status not in ('done', 'skipped')
      )::int as completion_descendant_count
    from tasks selected
    left join tasks parent
      on parent.id = selected.parent_task_id
      and parent.user_id = $1
    left join task_descendants descendants on descendants.root_id = selected.id
    where selected.user_id = $1
      and selected.id = any($2::uuid[])
    group by selected.id, parent.title`,
    [userId, taskRows.map((task) => task.id)],
  );

  return Object.fromEntries(rows.map((row) => [
    row.id,
    {
      parentTitle: row.parent_title,
      completionDescendantCount: Number(row.completion_descendant_count),
    },
  ]));
}

export async function getTaskEditorData(
  userId: string,
  taskId: string,
  timeZone: string,
): Promise<TaskEditorPayload> {
  const [task, projects, areaOptions, tagOptions, parentCandidates] = await Promise.all([
    getTaskDetailPrepared(userId, taskId, timeZone),
    listProjectOptions(userId),
    getDb()
      .select({ id: areas.id, name: areas.name, color: areas.color })
      .from(areas)
      .where(and(eq(areas.userId, userId), isNull(areas.archivedAt)))
      .orderBy(asc(areas.position)),
    getDb()
      .select({ id: tags.id, name: tags.name, color: tags.color })
      .from(tags)
      .where(eq(tags.userId, userId))
      .orderBy(asc(tags.name)),
    getDb()
      .select({
        id: tasks.id,
        title: tasks.title,
        parentTaskId: tasks.parentTaskId,
      })
      .from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        isNull(tasks.deletedAt),
        or(
          isNull(tasks.seriesId),
          notInArray(tasks.status, ["done", "canceled", "skipped"]),
        ),
      ))
      .orderBy(
        desc(tasks.priority),
        asc(tasks.plannedOn),
        asc(tasks.dueOn),
        desc(tasks.createdAt),
      )
      .limit(200),
  ]);

  return {
    task,
    timeZone,
    options: {
      projects,
      areas: areaOptions,
      tags: tagOptions,
      parentCandidates,
    },
  };
}

export async function listTodayTaskOverview(
  userId: string,
  today: string,
  timeZone: string,
  now = new Date(),
): Promise<{
  todayTasks: TodayTaskSummary[];
  completedTasks: TaskSummary[];
  inboxTasks: TaskSummary[];
  todayTaskHierarchy: TaskHierarchyContext;
  inboxTaskHierarchy: TaskHierarchyContext;
  todayTaskTotal: number;
  completedTaskTotal: number;
  hiddenDemand: Array<{ id: string; status: string; durationMinutes: number | null }>;
}> {
  await ensureRecurringTasksPrepared(userId, now);
  const prepared = { now, timeZone };
  const [allTodayTasks, allCompletedTasks, inboxTasks] = await Promise.all([
    listTasksPrepared(userId, { view: "today" }, prepared),
    listTasksPrepared(
      userId,
      { view: "completed", completedOn: today },
      prepared,
    ),
    listTasksPrepared(userId, { view: "inbox", limit: 5 }, prepared),
  ]);
  const todayTasks = allTodayTasks.slice(0, 100);
  const completedTasks = allCompletedTasks.slice(0, 100);
  const hiddenDemand = allTodayTasks.slice(100).map(({ id, status, durationMinutes }) => ({ id, status, durationMinutes }));
  const childRootIds = todayTasks
    .filter((task) => task.seriesId)
    .map((task) => task.id);
  const [childrenByTaskId, todayTaskHierarchy, inboxTaskHierarchy] = await Promise.all([
    childRootIds.length > 0
      ? listTaskChildrenPrepared(userId, childRootIds, timeZone)
      : Promise.resolve({} as Record<string, TaskDetailChild[]>),
    getTaskHierarchyContext(userId, todayTasks),
    getTaskHierarchyContext(userId, inboxTasks),
  ]);

  return {
    todayTasks: todayTasks.map((task) => ({
      ...task,
      children: childrenByTaskId[task.id] ?? [],
    })),
    completedTasks,
    inboxTasks,
    todayTaskHierarchy,
    inboxTaskHierarchy,
    todayTaskTotal: allTodayTasks.length,
    completedTaskTotal: allCompletedTasks.length,
    hiddenDemand,
  };
}

export async function createTask(
  userId: string,
  input: CreateTaskInput,
  options: TaskWriteOptions = {},
) {
  return withWorkReminderTransaction(userId, (tx, syncWorkReminders) =>
    createTaskInTransaction(userId, input, options, tx, syncWorkReminders));
}

/** The receipt and task commit together; the unique claim serializes concurrent replays. */
export async function createTaskIdempotently(
  userId: string,
  input: CreateTaskInput,
  options: TaskWriteOptions = {},
): Promise<{ id: string; title: string }> {
  if (!input.clientRequestId) return createTask(userId, input, options);
  const clientRequestId = input.clientRequestId;
  // Parsed input has stable defaults; sorted keys and set-like tags avoid JSON key order differences.
  const { clientRequestId: _requestId, ...payload } = input;
  void _requestId;
  const canonical = Object.fromEntries(Object.entries({ ...payload, tagIds: [...payload.tagIds].sort() }).sort(([a], [b]) => a.localeCompare(b)));
  const inputHash = sha256(JSON.stringify(canonical));
  return withWorkReminderTransaction(userId, async (tx, sync) => {
    const [claim] = await tx.insert(taskCreationRequests).values({
      userId, clientRequestId, inputHash,
    }).onConflictDoNothing({ target: [taskCreationRequests.userId, taskCreationRequests.clientRequestId] }).returning({ id: taskCreationRequests.id });
    if (!claim) {
      const [receipt] = await tx.select().from(taskCreationRequests).where(and(
        eq(taskCreationRequests.userId, userId), eq(taskCreationRequests.clientRequestId, clientRequestId),
      ));
      if (!receipt || receipt.inputHash !== inputHash) {
        throw new PublicHttpError(409, "TASK_REQUEST_CONFLICT", "같은 요청 식별자로 다른 작업을 추가할 수 없습니다.");
      }
      if (!receipt.result) throw new PublicHttpError(503, "TASK_REQUEST_PENDING", "작업 저장 결과를 아직 확인하지 못했습니다.");
      return receipt.result;
    }
    const task = await createTaskInTransaction(userId, input, options, tx, sync);
    const result = { id: task.id, title: task.title };
    await tx.update(taskCreationRequests).set({ taskId: task.id, result, updatedAt: new Date() }).where(eq(taskCreationRequests.id, claim.id));
    return result;
  });
}

export async function createTaskInTransaction(
  userId: string,
  input: CreateTaskInput,
  options: TaskWriteOptions,
  tx: RepositoryTransaction,
  syncWorkReminders: WorkReminderSync,
) {
  assertTaskDatesNotInPast(input, options.minimumDate);
  if (input.areaId) {
    const [area] = await tx
      .select({ id: areas.id })
      .from(areas)
      .where(and(eq(areas.id, input.areaId), eq(areas.userId, userId)))
      .limit(1);
    if (!area) throw new PublicHttpError(400, "INVALID_AREA", "선택한 영역을 사용할 수 없습니다.");
  }
  if (input.projectId) {
    const [project] = await tx
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.id, input.projectId), eq(projects.userId, userId)))
      .limit(1);
    if (!project) throw new PublicHttpError(400, "INVALID_PROJECT", "선택한 프로젝트를 사용할 수 없습니다.");
  }
  let parentContext:
    | {
        areaId: string | null;
        projectId: string | null;
        dueOn: string | null;
        seriesId: string | null;
        seriesOccurrenceAt: Date | null;
      }
    | undefined;
  if (input.parentTaskId) {
    const [parent] = await tx
      .select({
        id: tasks.id,
        areaId: tasks.areaId,
        projectId: tasks.projectId,
        dueOn: tasks.dueOn,
        seriesId: tasks.seriesId,
        seriesOccurrenceAt: tasks.seriesOccurrenceAt,
      })
      .from(tasks)
      .where(and(eq(tasks.id, input.parentTaskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
      .limit(1);
    if (!parent) throw new PublicHttpError(400, "INVALID_PARENT_TASK", "상위 작업을 사용할 수 없습니다.");
    parentContext = parent;
  }

  const [task] = await tx
    .insert(tasks)
    .values({
      userId,
      title: input.title,
      notes: input.notes ?? null,
      status: input.status,
      areaId: parentContext ? parentContext.areaId : input.areaId ?? null,
      projectId: parentContext ? parentContext.projectId : input.projectId ?? null,
      parentTaskId: input.parentTaskId ?? null,
      seriesId: parentContext?.seriesId ?? null,
      seriesOccurrenceAt: parentContext?.seriesOccurrenceAt ?? null,
      plannedOn: input.plannedOn ?? null,
      dueOn: Object.hasOwn(input, "dueOn")
        ? input.dueOn ?? null
        : parentContext?.dueOn ?? null,
      durationMinutes: input.durationMinutes ?? null,
      waitingFor: input.waitingFor ?? null,
      priority: input.priority,
    })
    .returning();

  if (input.tagIds.length > 0) {
    const ownedTags = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.userId, userId), inArray(tags.id, input.tagIds)));

    if (ownedTags.length !== input.tagIds.length) {
      throw new Error("One or more tags do not belong to this user.");
    }

    await tx.insert(taskTags).values(ownedTags.map((tag) => ({ taskId: task.id, tagId: tag.id })));
  }

  if (task.dueOn) await syncWorkReminders("task_due", [task.id]);
  return task;
}

export async function updateTask(
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
  options: TaskWriteOptions = {},
) {
  const result = await withWorkReminderTransaction(userId, (tx, syncWorkReminders) =>
    updateTaskInTransaction(userId, taskId, input, options, tx, syncWorkReminders));

  if (result.recurringCompletion) {
    await advanceRecurringSeries(
      userId,
      result.recurringCompletion.seriesId,
      result.recurringCompletion.occurrenceAt,
    );
  }

  return result.updated;
}

/** Domain update rules shared by atomic approved actions. Caller handles recurring completion after commit. */
export async function updateTaskInTransaction(
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
  options: TaskWriteOptions,
  tx: RepositoryTransaction,
  syncWorkReminders: WorkReminderSync,
) {
    const [existing] = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .limit(1);

    if (!existing) throw new TaskNotFoundError();

    let activeDescendantIds: string[] | undefined;
    const getActiveDescendantIds = async () => {
      activeDescendantIds ??= await collectDescendantIds(tx, userId, taskId);
      return activeDescendantIds;
    };

    // The cycle guard has to see trashed rows too. A descendant whose parent sits in the
    // trash is invisible to the active-only walk, so picking it as the new parent used to
    // close a loop that only became reachable once the trashed row was restored.
    let everyDescendantIds: string[] | undefined;
    const getEveryDescendantIds = async () => {
      everyDescendantIds ??= await collectDescendantIds(tx, userId, taskId, "all");
      return everyDescendantIds;
    };

    const { tagIds, restore, ...patch } = input;
    const statusChanged = patch.status !== undefined && patch.status !== existing.status;
    assertTaskDatesNotInPast(patch, options.minimumDate, existing);
    if (patch.status && existing.status === "skipped") {
      throw new PublicHttpError(
        409,
        "SKIPPED_TASK_IMMUTABLE",
        "놓친 반복 이력은 직접 상태를 변경할 수 없습니다.",
      );
    }
    if (
      patch.status &&
      existing.status !== "skipped" &&
      !canTransitionTask(existing.status, patch.status)
    ) {
      throw new PublicHttpError(
        409,
        "INVALID_TASK_TRANSITION",
        `${existing.status} 상태에서 ${patch.status} 상태로 바로 변경할 수 없습니다.`,
      );
    }
    const nextStatus = patch.status ?? existing.status;
    const nextWaitingFor = patch.waitingFor === undefined ? existing.waitingFor : patch.waitingFor;
    if (nextStatus === "waiting" && !nextWaitingFor?.trim()) {
      throw new PublicHttpError(
        400,
        "WAITING_FOR_REQUIRED",
        "대기 작업에는 기다리는 대상이나 조건이 필요합니다.",
      );
    }

    if (patch.areaId) {
      const [area] = await tx
        .select({ id: areas.id })
        .from(areas)
        .where(and(eq(areas.id, patch.areaId), eq(areas.userId, userId)))
        .limit(1);
      if (!area) throw new PublicHttpError(400, "INVALID_AREA", "선택한 영역을 사용할 수 없습니다.");
    }
    if (patch.projectId) {
      const [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, patch.projectId), eq(projects.userId, userId)))
        .limit(1);
      if (!project) throw new PublicHttpError(400, "INVALID_PROJECT", "선택한 프로젝트를 사용할 수 없습니다.");
    }
    let hierarchyPatch:
      | {
          areaId?: string | null;
          projectId?: string | null;
          seriesId: string | null;
          seriesOccurrenceAt: Date | null;
        }
      | undefined;
    if (patch.parentTaskId) {
      if (patch.parentTaskId === taskId) {
        throw new PublicHttpError(
          400,
          "INVALID_PARENT_TASK",
          "현재 작업 자신은 상위 작업으로 지정할 수 없습니다. 다른 작업을 선택해주세요.",
        );
      }
      const [parent] = await tx
        .select({
          id: tasks.id,
          areaId: tasks.areaId,
          projectId: tasks.projectId,
          seriesId: tasks.seriesId,
          seriesOccurrenceAt: tasks.seriesOccurrenceAt,
        })
        .from(tasks)
        .where(and(eq(tasks.id, patch.parentTaskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
        .limit(1);
      if (!parent) {
        throw new PublicHttpError(
          400,
          "INVALID_PARENT_TASK",
          "선택한 상위 작업을 찾을 수 없습니다. 목록을 새로고침한 뒤 다시 선택해주세요.",
        );
      }
      const descendants = await getEveryDescendantIds();
      if (descendants.includes(parent.id)) {
        throw new PublicHttpError(
          400,
          "INVALID_PARENT_TASK",
          "현재 작업의 하위 작업은 상위 작업으로 지정할 수 없습니다. 다른 작업을 선택해주세요.",
        );
      }
      hierarchyPatch = {
        areaId: parent.areaId,
        projectId: parent.projectId,
        seriesId: parent.seriesId,
        seriesOccurrenceAt: parent.seriesOccurrenceAt,
      };
    } else if (
      Object.hasOwn(patch, "parentTaskId") &&
      patch.parentTaskId === null &&
      existing.parentTaskId &&
      existing.seriesId
    ) {
      hierarchyPatch = { seriesId: null, seriesOccurrenceAt: null };
    }

    const parentChanged = Object.hasOwn(patch, "parentTaskId") &&
      patch.parentTaskId !== existing.parentTaskId;
    const nextProjectId = hierarchyPatch?.projectId !== undefined
      ? hierarchyPatch.projectId
      : patch.projectId !== undefined
        ? patch.projectId
        : existing.projectId;
    const nextAreaId = hierarchyPatch?.areaId !== undefined
      ? hierarchyPatch.areaId
      : patch.areaId !== undefined
        ? patch.areaId
        : existing.areaId;
    const classificationChanged = nextProjectId !== existing.projectId ||
      nextAreaId !== existing.areaId ||
      hierarchyPatch?.seriesId !== undefined ||
      parentChanged;
    const restoreChanged = restore === true && existing.deletedAt !== null;
    const activeIds = statusChanged || classificationChanged
      ? await getActiveDescendantIds()
      : [];
    const statusDescendantIds = statusChanged && patch.status && activeIds.length > 0
      ? (await tx
          .select({ id: tasks.id, status: tasks.status })
          .from(tasks)
          .where(and(
            eq(tasks.userId, userId),
            inArray(tasks.id, activeIds),
          )))
          .filter((task) => task.status !== "skipped" && task.status !== patch.status)
          .map((task) => task.id)
      : [];
    const classificationDescendantIds = classificationChanged ? activeIds : [];
    const restoreDescendantIds = restoreChanged
      ? await collectDescendantIds(tx, userId, taskId, "deleted")
      : [];
    const cascadeDescendantIds = [...new Set([
      ...statusDescendantIds,
      ...classificationDescendantIds,
      ...restoreDescendantIds,
    ])];
    const selfOnlyRequested = options.cascadeDescendants === false;
    const canReopenSelfOnly = existing.status === "done" &&
      statusDescendantIds.length > 0 &&
      !classificationChanged &&
      !restoreChanged &&
      patch.status === "active";

    if (
      cascadeDescendantIds.length > 0 &&
      (options.hierarchyConfirmed === false || (selfOnlyRequested && !canReopenSelfOnly))
    ) {
      throwHierarchyConfirmation({
        action: restoreChanged
          ? "restore"
          : statusDescendantIds.length > 0 && classificationChanged
            ? "update"
            : statusDescendantIds.length > 0
              ? "status"
              : "move",
        subjectTitle: existing.title,
        descendantCount: cascadeDescendantIds.length,
        ...(statusDescendantIds.length > 0 ? { nextStatus: patch.status } : {}),
        ...(canReopenSelfOnly ? { allowSelfOnly: true } : {}),
      });
    }

    const now = new Date();
    if (
      existing.status === "done" &&
      patch.status === "active" &&
      !existing.parentTaskId &&
      !patch.parentTaskId &&
      existing.seriesId &&
      existing.seriesOccurrenceAt
    ) {
      await prepareRecurringOccurrenceReopen(
        tx,
        userId,
        taskId,
        existing.seriesId,
        {
          plannedOn: patch.plannedOn === undefined
            ? existing.plannedOn
            : patch.plannedOn,
          seriesOccurrenceAt: existing.seriesOccurrenceAt,
        },
        syncWorkReminders,
        now,
      );
    }

    const statusPatch = statusChanged && patch.status
      ? taskCompletionPatch(patch.status, now)
      : {};
    const [updated] = await tx
      .update(tasks)
      .set({
        ...patch,
        ...statusPatch,
        ...(hierarchyPatch ?? {}),
        ...(restore ? { deletedAt: null } : {}),
        updatedAt: now,
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning();

    if (cascadeDescendantIds.length > 0 && !selfOnlyRequested) {
      if (statusDescendantIds.length > 0 && patch.status) {
        await tx
          .update(tasks)
          .set({
            ...taskCompletionPatch(patch.status, now),
            ...(patch.status === "waiting" ? { waitingFor: nextWaitingFor } : {}),
          })
          .where(and(
            eq(tasks.userId, userId),
            inArray(tasks.id, statusDescendantIds),
          ));
      }
      if (classificationChanged || restoreChanged) {
        await tx
          .update(tasks)
          .set({
            ...(classificationChanged
              ? {
                  projectId: updated.projectId,
                  areaId: updated.areaId,
                  ...(hierarchyPatch?.seriesId !== undefined
                    ? {
                        seriesId: updated.seriesId,
                        seriesOccurrenceAt: updated.seriesOccurrenceAt,
                      }
                    : {}),
                }
              : {}),
            ...(restoreChanged ? { deletedAt: null } : {}),
            updatedAt: now,
          })
          .where(and(
            eq(tasks.userId, userId),
            inArray(tasks.id, [...new Set([
              ...classificationDescendantIds,
              ...restoreDescendantIds,
            ])]),
          ));
      }
    }

    if (tagIds) {
      await tx.delete(taskTags).where(eq(taskTags.taskId, taskId));
      if (tagIds.length > 0) {
        const ownedTags = await tx
          .select({ id: tags.id })
          .from(tags)
          .where(and(eq(tags.userId, userId), inArray(tags.id, tagIds)));
        if (ownedTags.length !== tagIds.length) {
          throw new PublicHttpError(400, "INVALID_TAG", "선택한 태그를 사용할 수 없습니다.");
        }
        await tx.insert(taskTags).values(ownedTags.map((tag) => ({ taskId, tagId: tag.id })));
      }
    }

    const recurringCompletion =
      statusChanged &&
      patch.status === "done" &&
      !existing.parentTaskId &&
      existing.seriesId &&
      existing.seriesOccurrenceAt
      ? {
          seriesId: existing.seriesId,
          occurrenceAt: existing.seriesOccurrenceAt,
        }
      : null;

    if (statusChanged || restoreChanged || updated.dueOn !== existing.dueOn) {
      await syncWorkReminders("task_due", [...new Set([
        taskId,
        ...(!selfOnlyRequested ? [...statusDescendantIds, ...restoreDescendantIds] : []),
      ])], now);
    }
    return { updated, recurringCompletion };
}

export async function softDeleteTask(
  userId: string,
  taskId: string,
  options: Pick<TaskWriteOptions, "hierarchyConfirmed"> = {},
) {
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const [existing] = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
      .limit(1);
    if (!existing) throw new TaskNotFoundError();

    const descendantIds = await collectDescendantIds(tx, userId, taskId);
    if (descendantIds.length > 0 && options.hierarchyConfirmed === false) {
      throwHierarchyConfirmation({
        action: "trash",
        subjectTitle: existing.title,
        descendantCount: descendantIds.length,
      });
    }

    const now = new Date();
    const deleted = await tx
      .update(tasks)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(
        eq(tasks.userId, userId),
        inArray(tasks.id, [taskId, ...descendantIds]),
        isNull(tasks.deletedAt),
      ))
      .returning();
    await syncWorkReminders("task_due", deleted.map((task) => task.id), now);
    return deleted.find((task) => task.id === taskId)!;
  });
}

export async function softDeleteTasksBulk(
  userId: string,
  taskIds: string[],
  options: Pick<TaskWriteOptions, "hierarchyConfirmed"> & { stopRecurring?: boolean } = {},
) {
  const uniqueIds = [...new Set(taskIds)];
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const ownedTasks = await tx
      .select({ id: tasks.id, seriesId: tasks.seriesId, parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          inArray(tasks.id, uniqueIds),
          isNull(tasks.deletedAt),
        ),
      );
    if (ownedTasks.length !== uniqueIds.length) {
      throw new PublicHttpError(
        404,
        "TASK_NOT_FOUND",
        "하나 이상의 작업을 찾을 수 없습니다.",
      );
    }

    const descendantIds = new Set<string>();
    for (const taskId of uniqueIds) {
      for (const descendantId of await collectDescendantIds(tx, userId, taskId)) {
        descendantIds.add(descendantId);
      }
    }
    if (descendantIds.size > 0 && options.hierarchyConfirmed === false) {
      throwHierarchyConfirmation({
        action: "trash",
        subjectTitle: uniqueIds.length === 1 ? "선택한 작업" : `선택한 ${uniqueIds.length}개 작업`,
        descendantCount: descendantIds.size,
      });
    }

    const targetIds = [...new Set([...uniqueIds, ...descendantIds])];
    const now = new Date();
    if (options.stopRecurring) {
      await stopRecurringSeriesInTransaction(tx, userId, ownedTasks.flatMap((task) =>
        task.seriesId && !task.parentTaskId ? [task.seriesId] : [],
      ), now);
    }
    const deleted = await tx
      .update(tasks)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(
          eq(tasks.userId, userId),
          inArray(tasks.id, targetIds),
          isNull(tasks.deletedAt),
        ),
      )
      .returning({ id: tasks.id });
    if (deleted.length !== targetIds.length) {
      throw new PublicHttpError(
        404,
        "TASK_NOT_FOUND",
        "하나 이상의 작업을 찾을 수 없습니다.",
      );
    }
    await syncWorkReminders("task_due", targetIds, now);
    return deleted.map((task) => task.id);
  });
}

export async function hardDeleteTask(
  userId: string,
  taskId: string,
  options: Pick<TaskWriteOptions, "hierarchyConfirmed"> = {},
) {
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const [existing] = await tx
      .select({ id: tasks.id, title: tasks.title })
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNotNull(tasks.deletedAt)))
      .limit(1);
    if (!existing) throw new TaskNotFoundError();

    const descendantIds = await collectDescendantIds(tx, userId, taskId, "all");
    if (descendantIds.length > 0 && options.hierarchyConfirmed === false) {
      throwHierarchyConfirmation({
        action: "delete",
        subjectTitle: existing.title,
        descendantCount: descendantIds.length,
      });
    }

    const [deleted] = await tx
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNotNull(tasks.deletedAt)))
      .returning({ id: tasks.id });
    if (!deleted) throw new TaskNotFoundError();
    await syncWorkReminders("task_due", [taskId, ...descendantIds]);
    return deleted;
  });
}

export async function updateTasksBulk(
  userId: string,
  taskIds: string[],
  patch: {
    status?: UpdateTaskInput["status"];
    projectId?: string | null;
    areaId?: string | null;
    plannedOn?: string | null;
    dueOn?: string | null;
  },
  options: TaskWriteOptions = {},
) {
  const uniqueIds = [...new Set(taskIds)];
  if (patch.status === "done") {
    const descendantIds = await getBulkHierarchyDescendantIds(userId, uniqueIds);
    if (descendantIds.length > 0 && options.hierarchyConfirmed === false) {
      throwHierarchyConfirmation({
        action: Object.hasOwn(patch, "projectId") || Object.hasOwn(patch, "areaId")
          ? "update"
          : "status",
        subjectTitle: uniqueIds.length === 1 ? "선택한 작업" : `선택한 ${uniqueIds.length}개 작업`,
        descendantCount: descendantIds.length,
        nextStatus: patch.status,
      });
    }
    const updated = [];
    const rootIds = uniqueIds.filter((taskId) => !descendantIds.includes(taskId));
    for (const taskId of rootIds) {
      updated.push(await updateTask(userId, taskId, patch, {
        ...options,
        hierarchyConfirmed: true,
      }));
    }
    return [...new Set([...updated.map((task) => task.id), ...descendantIds])];
  }
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const ownedTasks = await tx
      .select({
        id: tasks.id,
        status: tasks.status,
        waitingFor: tasks.waitingFor,
        plannedOn: tasks.plannedOn,
        dueOn: tasks.dueOn,
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          inArray(tasks.id, uniqueIds),
          isNull(tasks.deletedAt),
        ),
      );
    if (ownedTasks.length !== uniqueIds.length) {
      throw new PublicHttpError(404, "TASK_NOT_FOUND", "하나 이상의 작업을 찾을 수 없습니다.");
    }
    for (const existing of ownedTasks) {
      assertTaskDatesNotInPast(patch, options.minimumDate, existing);
    }
    if (patch.status) {
      const invalid = ownedTasks.find(
        (task) =>
          task.status === "skipped" ||
          !canTransitionTask(task.status, patch.status!) ||
          (patch.status === "waiting" && !task.waitingFor?.trim()),
      );
      if (invalid) {
        throw new PublicHttpError(
          409,
          "INVALID_TASK_TRANSITION",
          "선택한 작업 중 해당 상태로 변경할 수 없는 항목이 있습니다.",
        );
      }
    }
    if (patch.projectId) {
      const [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, patch.projectId), eq(projects.userId, userId)))
        .limit(1);
      if (!project) throw new PublicHttpError(400, "INVALID_PROJECT", "프로젝트를 사용할 수 없습니다.");
    }
    if (patch.areaId) {
      const [area] = await tx
        .select({ id: areas.id })
        .from(areas)
        .where(and(eq(areas.id, patch.areaId), eq(areas.userId, userId)))
        .limit(1);
      if (!area) throw new PublicHttpError(400, "INVALID_AREA", "영역을 사용할 수 없습니다.");
    }

    const hasPlacementChange = Object.hasOwn(patch, "projectId") ||
      Object.hasOwn(patch, "areaId");
    const hierarchyAction = patch.status && hasPlacementChange
      ? "update"
      : patch.status
        ? "status"
        : hasPlacementChange
          ? "move"
          : null;
    const descendantIds = new Set<string>();
    if (hierarchyAction) {
      for (const taskId of uniqueIds) {
        for (const descendantId of await collectDescendantIds(tx, userId, taskId)) {
          descendantIds.add(descendantId);
        }
      }
      if (descendantIds.size > 0 && options.hierarchyConfirmed === false) {
        throwHierarchyConfirmation({
          action: hierarchyAction,
          subjectTitle: uniqueIds.length === 1 ? "선택한 작업" : `선택한 ${uniqueIds.length}개 작업`,
          descendantCount: descendantIds.size,
          ...(patch.status ? { nextStatus: patch.status } : {}),
        });
      }
    }

    const now = new Date();
    const statusPatch = patch.status ? taskCompletionPatch(patch.status, now) : {};
    const updatedIds = new Set((await tx
      .update(tasks)
      .set({ ...patch, ...statusPatch, updatedAt: now })
      .where(and(
        eq(tasks.userId, userId),
        inArray(tasks.id, uniqueIds),
      ))
      .returning({ id: tasks.id })).map((task) => task.id));

    if (descendantIds.size > 0 && patch.status) {
      const statusUpdated = await tx
        .update(tasks)
        .set(taskCompletionPatch(patch.status, now))
        .where(and(
          eq(tasks.userId, userId),
          inArray(tasks.id, [...descendantIds]),
          notInArray(tasks.status, ["skipped"]),
        ))
        .returning({ id: tasks.id });
      for (const task of statusUpdated) updatedIds.add(task.id);
    }
    if (
      descendantIds.size > 0 &&
      (Object.hasOwn(patch, "projectId") || Object.hasOwn(patch, "areaId"))
    ) {
      const moved = await tx
        .update(tasks)
        .set({
          ...(Object.hasOwn(patch, "projectId") ? { projectId: patch.projectId } : {}),
          ...(Object.hasOwn(patch, "areaId") ? { areaId: patch.areaId } : {}),
          updatedAt: now,
        })
        .where(and(
          eq(tasks.userId, userId),
          inArray(tasks.id, [...descendantIds]),
        ))
        .returning({ id: tasks.id });
      for (const task of moved) updatedIds.add(task.id);
    }
    if (patch.status !== undefined || Object.hasOwn(patch, "dueOn")) {
      await syncWorkReminders("task_due", [...updatedIds], now);
    }
    return [...updatedIds];
  });
}

async function getBulkHierarchyDescendantIds(userId: string, taskIds: string[]) {
  return getDb().transaction(async (tx) => {
    const ownedTasks = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        inArray(tasks.id, taskIds),
        isNull(tasks.deletedAt),
      ));
    if (ownedTasks.length !== taskIds.length) {
      throw new PublicHttpError(404, "TASK_NOT_FOUND", "하나 이상의 작업을 찾을 수 없습니다.");
    }

    const descendantIds = new Set<string>();
    for (const taskId of taskIds) {
      for (const descendantId of await collectDescendantIds(tx, userId, taskId)) {
        descendantIds.add(descendantId);
      }
    }
    return [...descendantIds];
  });
}

export async function reorderTasks(userId: string, taskIds: string[]) {
  return getDb().transaction(async (tx) => {
    const owned = await tx
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          inArray(tasks.id, taskIds),
          isNull(tasks.deletedAt),
        ),
      );
    if (owned.length !== taskIds.length) {
      throw new PublicHttpError(404, "TASK_NOT_FOUND", "하나 이상의 작업을 찾을 수 없습니다.");
    }
    for (const [position, taskId] of taskIds.entries()) {
      await tx
        .update(tasks)
        .set({ position, updatedAt: new Date() })
        .where(and(eq(tasks.userId, userId), eq(tasks.id, taskId)));
    }
    return taskIds;
  });
}

export async function listProjects(userId: string) {
  return projectSummaryQuery(userId);
}

function projectSummaryQuery(userId: string, projectId?: string) {
  return getDb()
    .select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      status: projects.status,
      color: projects.color,
      icon: projects.icon,
      dueOn: projects.dueOn,
      areaId: projects.areaId,
      areaName: areas.name,
      lastReviewedAt: projects.lastReviewedAt,
      reviewIntervalDays: projects.reviewIntervalDays,
      createdAt: projects.createdAt,
      completedTaskCount: sql<number>`count(${tasks.id}) filter (where ${tasks.status} = 'done' and ${tasks.seriesId} is null and ${tasks.deletedAt} is null)::int`,
      totalTaskCount: sql<number>`count(${tasks.id}) filter (where (${tasks.seriesId} is null or ${tasks.status} not in ('done', 'canceled', 'skipped')) and ${tasks.deletedAt} is null)::int`,
      nextActionCount: sql<number>`count(${tasks.id}) filter (where ${tasks.status} = 'active' and ${tasks.deletedAt} is null)::int`,
      openTaskCount: sql<number>`count(${tasks.id}) filter (where ${tasks.status} not in ('done', 'canceled', 'skipped') and ${tasks.deletedAt} is null)::int`,
    })
    .from(projects)
    .leftJoin(areas, eq(projects.areaId, areas.id))
    .leftJoin(tasks, eq(projects.id, tasks.projectId))
    .where(and(
      eq(projects.userId, userId),
      isNull(projects.deletedAt),
      projectId !== undefined ? eq(projects.id, projectId) : undefined,
    ))
    .groupBy(projects.id, areas.id)
    .orderBy(asc(projects.position), asc(projects.name));
}

export function listProjectOptions(userId: string) {
  return getDb()
    .select({ id: projects.id, name: projects.name })
    .from(projects)
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt)))
    .orderBy(asc(projects.position), asc(projects.name));
}

export async function createProject(
  userId: string,
  input: {
    name: string;
    description?: string | null;
    areaId?: string | null;
    dueOn?: string | null;
    color: string;
    icon?: ProjectIconName;
    reviewIntervalDays: number;
  },
) {
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    if (input.areaId) {
      const [area] = await tx
        .select({ id: areas.id })
        .from(areas)
        .where(and(eq(areas.id, input.areaId), eq(areas.userId, userId)))
        .limit(1);
      if (!area) throw new PublicHttpError(400, "INVALID_AREA", "선택한 영역을 사용할 수 없습니다.");
    }
    const [project] = await tx
      .insert(projects)
      .values({ userId, ...input })
      .returning();
    await syncWorkReminders("project_review", [project.id]);
    return project;
  });
}

export async function getProjectDetail(userId: string, projectId: string, input: { page?: number; sort?: ListTasksInput["sort"] } = {}) {
  // Route parameters can be malformed; preserve a missing-project response
  // instead of passing an invalid UUID to PostgreSQL.
  const [project] = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(projectId)
    ? await projectSummaryQuery(userId, projectId).limit(1)
    : [];
  if (!project) {
    throw new PublicHttpError(404, "PROJECT_NOT_FOUND", "프로젝트를 찾을 수 없습니다.");
  }
  const taskPage = await listTaskPage(userId, { view: "all", projectId, ...input });
  return { ...project, tasks: taskPage.tasks, taskPage };
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: UpdateProjectInput,
) {
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const [existing] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .limit(1);
    if (!existing) {
      throw new PublicHttpError(404, "PROJECT_NOT_FOUND", "프로젝트를 찾을 수 없습니다.");
    }
    if (input.areaId) {
      const [area] = await tx
        .select({ id: areas.id })
        .from(areas)
        .where(and(eq(areas.id, input.areaId), eq(areas.userId, userId)))
        .limit(1);
      if (!area) throw new PublicHttpError(400, "INVALID_AREA", "영역을 사용할 수 없습니다.");
    }
    const { reviewed, restore, ...patch } = input;
    const [updated] = await tx
      .update(projects)
      .set({
        ...patch,
        ...(patch.status
          ? { completedAt: patch.status === "completed" ? new Date() : null }
          : {}),
        ...(reviewed ? { lastReviewedAt: new Date() } : {}),
        ...(restore ? { deletedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .returning();
    if (reviewed || (restore && existing.deletedAt) || updated.status !== existing.status
      || updated.reviewIntervalDays !== existing.reviewIntervalDays) {
      await syncWorkReminders("project_review", [projectId]);
    }
    return updated;
  });
}

export async function softDeleteProject(userId: string, projectId: string) {
  return withWorkReminderTransaction(userId, async (tx, syncWorkReminders) => {
    const [project] = await tx
      .update(projects)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(projects.id, projectId),
          eq(projects.userId, userId),
          isNull(projects.deletedAt),
        ),
      )
      .returning({ id: projects.id });
    if (!project) {
      throw new PublicHttpError(404, "PROJECT_NOT_FOUND", "프로젝트를 찾을 수 없습니다.");
    }
    await tx
      .update(tasks)
      .set({ projectId: null, updatedAt: new Date() })
      .where(and(eq(tasks.userId, userId), eq(tasks.projectId, projectId)));
    await syncWorkReminders("project_review", [projectId]);
    return project;
  });
}

export function listAreas(userId: string) {
  return getDb()
    .select()
    .from(areas)
    .where(and(eq(areas.userId, userId), isNull(areas.archivedAt)))
    .orderBy(asc(areas.position));
}

export async function createArea(userId: string, input: { name: string; color: string }) {
  const [area] = await getDb().insert(areas).values({ userId, ...input }).returning();
  return area;
}

export async function updateArea(
  userId: string,
  areaId: string,
  input: { name?: string; color?: string; restore?: boolean },
) {
  const { restore, ...patch } = input;
  const [area] = await getDb()
    .update(areas)
    .set({ ...patch, ...(restore ? { archivedAt: null } : {}), updatedAt: new Date() })
    .where(and(eq(areas.id, areaId), eq(areas.userId, userId)))
    .returning();
  if (!area) throw new PublicHttpError(404, "AREA_NOT_FOUND", "영역을 찾을 수 없습니다.");
  return area;
}

export async function archiveArea(userId: string, areaId: string) {
  const [area] = await getDb()
    .update(areas)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(areas.id, areaId), eq(areas.userId, userId), isNull(areas.archivedAt)))
    .returning({ id: areas.id });
  if (!area) throw new PublicHttpError(404, "AREA_NOT_FOUND", "영역을 찾을 수 없습니다.");
  return area;
}

export function listTags(userId: string) {
  return getDb().select().from(tags).where(eq(tags.userId, userId)).orderBy(asc(tags.name));
}

export async function createTag(userId: string, input: { name: string; color: string }) {
  const [tag] = await getDb().insert(tags).values({ userId, ...input }).returning();
  return tag;
}

export async function getTaskSeries(userId: string, seriesId: string) {
  const [series] = await getDb()
    .select()
    .from(taskSeries)
    .where(and(eq(taskSeries.id, seriesId), eq(taskSeries.userId, userId)))
    .limit(1);
  if (!series) {
    throw new PublicHttpError(404, "TASK_SERIES_NOT_FOUND", "반복 작업을 찾을 수 없습니다.");
  }
  return series;
}

async function getUserTimeZone(userId: string) {
  const [user] = await getDb()
    .select({ timeZone: users.timeZone })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user?.timeZone ?? "Asia/Seoul";
}

function assertTaskDatesNotInPast(
  input: {
    plannedOn?: string | null;
    dueOn?: string | null;
  },
  minimumDate?: string,
  existing?: {
    plannedOn: string | null;
    dueOn: string | null;
  },
) {
  if (!minimumDate) return;

  const fields = [
    ["plannedOn", "계획일"],
    ["dueOn", "마감일"],
  ] as const;
  for (const [field, label] of fields) {
    const value = input[field];
    if (
      value === undefined ||
      value === null ||
      value >= minimumDate ||
      existing?.[field] === value
    ) {
      continue;
    }
    throw new PublicHttpError(
      400,
      "TASK_DATE_IN_PAST",
      `${label}은 오늘 이전 날짜로 지정할 수 없습니다.`,
      { field, minimumDate },
    );
  }
}

function withTaskMetadata<T extends {
  seriesOccurrenceAt: Date | null;
  plannedOn: string | null;
  seriesRrule: string | null;
  seriesStartsAt: Date | null;
  seriesTimeZone: string | null;
}>(
  task: T,
  timeZone: string,
) {
  const {
    seriesRrule,
    seriesStartsAt,
    seriesTimeZone,
    ...summary
  } = task;
  return {
    ...summary,
    recurrenceSchedule: seriesRrule && seriesStartsAt
      ? formatRecurrenceSchedule(
          seriesRrule,
          getDateKey(seriesStartsAt, seriesTimeZone ?? timeZone),
        )
      : null,
    carryoverDays: getCarryoverDays({
      seriesOccurrenceAt: task.seriesOccurrenceAt,
      plannedOn: task.plannedOn,
      timeZone,
    }),
  };
}

async function collectDescendantIds(
  tx: RepositoryTransaction,
  userId: string,
  rootTaskId: string,
  visibility: "active" | "deleted" | "all" = "active",
) {
  const rows = await tx
    .select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
    .from(tasks)
    .where(and(
      eq(tasks.userId, userId),
      visibility === "active"
        ? isNull(tasks.deletedAt)
        : visibility === "deleted"
          ? isNotNull(tasks.deletedAt)
          : undefined,
    ));
  const ids: string[] = [];
  const queue = [rootTaskId];
  while (queue.length > 0) {
    const parentTaskId = queue.shift()!;
    for (const row of rows) {
      if (row.parentTaskId !== parentTaskId || ids.includes(row.id)) continue;
      ids.push(row.id);
      queue.push(row.id);
    }
  }
  return ids;
}

function throwHierarchyConfirmation({
  action,
  subjectTitle,
  descendantCount,
  nextStatus,
  allowSelfOnly,
}: {
  action: TaskHierarchyAction;
  subjectTitle: string;
  descendantCount: number;
  nextStatus?: UpdateTaskInput["status"];
  allowSelfOnly?: true;
}): never {
  throw new PublicHttpError(
    409,
    HIERARCHY_CONFIRMATION_ERROR_CODE,
    "하위 작업에 함께 적용되는 변경입니다. 영향 범위를 확인해주세요.",
    {
      kind: HIERARCHY_CONFIRMATION_KIND,
      action,
      subjectTitle,
      descendantCount,
      ...(nextStatus ? { nextStatus } : {}),
      ...(allowSelfOnly ? { allowSelfOnly } : {}),
    },
  );
}

export async function updateTag(userId: string, tagId: string, input: { name: string; color: string }) {
  const [tag] = await getDb().update(tags).set(input).where(and(eq(tags.id, tagId), eq(tags.userId, userId))).returning();
  if (!tag) throw new PublicHttpError(404, "TAG_NOT_FOUND", "태그를 찾을 수 없습니다.");
  return tag;
}

export async function deleteTag(userId: string, tagId: string) {
  const [tag] = await getDb().delete(tags).where(and(eq(tags.id, tagId), eq(tags.userId, userId))).returning({ id: tags.id });
  if (!tag) throw new PublicHttpError(404, "TAG_NOT_FOUND", "태그를 찾을 수 없습니다.");
  return tag;
}
