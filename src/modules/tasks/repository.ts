import "server-only";

import { and, asc, desc, eq, gt, ilike, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  areas,
  projects,
  tags,
  taskSeries,
  taskTags,
  tasks,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/http";
import { canTransitionTask, getDateKey, getUpcomingDateKey, taskCompletionPatch } from "@/modules/tasks/domain";
import type { CreateTaskInput, UpdateTaskInput } from "@/modules/tasks/schemas";

export class TaskNotFoundError extends Error {
  constructor() {
    super("Task not found.");
    this.name = "TaskNotFoundError";
  }
}

export async function listTasks(
  userId: string,
  input: {
    view: "inbox" | "today" | "upcoming" | "waiting" | "someday" | "trash" | "all";
    projectId?: string;
    query?: string;
    limit: number;
  },
) {
  const today = getDateKey();
  const upcoming = getUpcomingDateKey();
  const conditions = [eq(tasks.userId, userId)];

  if (input.view === "trash") {
    conditions.push(isNotNull(tasks.deletedAt));
  } else {
    conditions.push(isNull(tasks.deletedAt));
  }

  if (input.view === "inbox") conditions.push(eq(tasks.status, "inbox"));
  if (input.view === "waiting") conditions.push(eq(tasks.status, "waiting"));
  if (input.view === "someday") conditions.push(eq(tasks.status, "someday"));
  if (input.view === "today") {
    conditions.push(
      and(
        or(eq(tasks.plannedOn, today), lte(tasks.dueOn, today)),
        sql`${tasks.status} not in ('done', 'canceled')`,
      )!,
    );
  }
  if (input.view === "upcoming") {
    conditions.push(
      and(
        gt(tasks.plannedOn, today),
        lte(tasks.plannedOn, upcoming),
        sql`${tasks.status} not in ('done', 'canceled')`,
      )!,
    );
  }
  if (input.projectId) conditions.push(eq(tasks.projectId, input.projectId));
  if (input.query) {
    conditions.push(or(ilike(tasks.title, `%${input.query}%`), ilike(tasks.notes, `%${input.query}%`))!);
  }

  return getDb()
    .select({
      id: tasks.id,
      title: tasks.title,
      notes: tasks.notes,
      status: tasks.status,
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
      completedAt: tasks.completedAt,
      deletedAt: tasks.deletedAt,
      createdAt: tasks.createdAt,
    })
    .from(tasks)
    .leftJoin(projects, eq(tasks.projectId, projects.id))
    .leftJoin(areas, eq(tasks.areaId, areas.id))
    .where(and(...conditions))
    .orderBy(desc(tasks.priority), asc(tasks.plannedOn), asc(tasks.dueOn), desc(tasks.createdAt))
    .limit(input.limit);
}

export async function createTask(userId: string, input: CreateTaskInput) {
  return getDb().transaction(async (tx) => {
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
    if (input.parentTaskId) {
      const [parent] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, input.parentTaskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
        .limit(1);
      if (!parent) throw new PublicHttpError(400, "INVALID_PARENT_TASK", "상위 작업을 사용할 수 없습니다.");
    }

    const [task] = await tx
      .insert(tasks)
      .values({
        userId,
        title: input.title,
        notes: input.notes ?? null,
        status: input.status,
        areaId: input.areaId ?? null,
        projectId: input.projectId ?? null,
        parentTaskId: input.parentTaskId ?? null,
        plannedOn: input.plannedOn ?? null,
        dueOn: input.dueOn ?? null,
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

    return task;
  });
}

export async function updateTask(userId: string, taskId: string, input: UpdateTaskInput) {
  return getDb().transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .limit(1);

    if (!existing) throw new TaskNotFoundError();

    const { tagIds, restore, ...patch } = input;
    if (patch.status && !canTransitionTask(existing.status, patch.status)) {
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
    if (patch.parentTaskId) {
      if (patch.parentTaskId === taskId) {
        throw new PublicHttpError(400, "INVALID_PARENT_TASK", "작업 자신을 상위 작업으로 지정할 수 없습니다.");
      }
      const [parent] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, patch.parentTaskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
        .limit(1);
      if (!parent) throw new PublicHttpError(400, "INVALID_PARENT_TASK", "상위 작업을 사용할 수 없습니다.");
    }

    const statusPatch = patch.status ? taskCompletionPatch(patch.status) : {};
    const [updated] = await tx
      .update(tasks)
      .set({
        ...patch,
        ...statusPatch,
        ...(restore ? { deletedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning();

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

    return updated;
  });
}

export async function softDeleteTask(userId: string, taskId: string) {
  const [deleted] = await getDb()
    .update(tasks)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), isNull(tasks.deletedAt)))
    .returning();

  if (!deleted) throw new TaskNotFoundError();
  return deleted;
}

export async function listProjects(userId: string) {
  return getDb()
    .select({
      id: projects.id,
      name: projects.name,
      description: projects.description,
      status: projects.status,
      color: projects.color,
      dueOn: projects.dueOn,
      areaId: projects.areaId,
      areaName: areas.name,
      openTaskCount: sql<number>`count(${tasks.id}) filter (where ${tasks.status} not in ('done', 'canceled') and ${tasks.deletedAt} is null)::int`,
    })
    .from(projects)
    .leftJoin(areas, eq(projects.areaId, areas.id))
    .leftJoin(tasks, eq(projects.id, tasks.projectId))
    .where(and(eq(projects.userId, userId), isNull(projects.deletedAt)))
    .groupBy(projects.id, areas.id)
    .orderBy(asc(projects.position), asc(projects.name));
}

export async function createProject(
  userId: string,
  input: { name: string; description?: string | null; areaId?: string | null; dueOn?: string | null; color: string },
) {
  return getDb().transaction(async (tx) => {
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
    return project;
  });
}

export function listAreas(userId: string) {
  return getDb().select().from(areas).where(eq(areas.userId, userId)).orderBy(asc(areas.position));
}

export async function createArea(userId: string, input: { name: string; color: string }) {
  const [area] = await getDb().insert(areas).values({ userId, ...input }).returning();
  return area;
}

export function listTags(userId: string) {
  return getDb().select().from(tags).where(eq(tags.userId, userId)).orderBy(asc(tags.name));
}

export async function createTag(userId: string, input: { name: string; color: string }) {
  const [tag] = await getDb().insert(tags).values({ userId, ...input }).returning();
  return tag;
}

export async function createSeries(
  userId: string,
  input: {
    title: string;
    rrule: string;
    startsAt: Date;
    timeZone: string;
    generationHorizonDays: number;
    taskTemplate: Record<string, unknown>;
  },
) {
  return getDb().transaction(async (tx) => {
    const areaId = typeof input.taskTemplate.areaId === "string" ? input.taskTemplate.areaId : null;
    const projectId = typeof input.taskTemplate.projectId === "string" ? input.taskTemplate.projectId : null;
    if (areaId) {
      const [area] = await tx
        .select({ id: areas.id })
        .from(areas)
        .where(and(eq(areas.id, areaId), eq(areas.userId, userId)))
        .limit(1);
      if (!area) throw new PublicHttpError(400, "INVALID_AREA", "선택한 영역을 사용할 수 없습니다.");
    }
    if (projectId) {
      const [project] = await tx
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
        .limit(1);
      if (!project) throw new PublicHttpError(400, "INVALID_PROJECT", "선택한 프로젝트를 사용할 수 없습니다.");
    }
    const [series] = await tx
      .insert(taskSeries)
      .values({ userId, ...input, nextOccurrenceAt: input.startsAt })
      .returning();
    return series;
  });
}
