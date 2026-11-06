import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db/client";
import { areas, goalProjects, goals, projects } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type { CreateGoalInput, UpdateGoalInput } from "./schemas";
import type { GoalSummary } from "./types";

type Database = ReturnType<typeof getDb>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
function notFound() { return new PublicHttpError(404, "GOAL_NOT_FOUND", "목표를 찾을 수 없습니다."); }

function selectGoalRows(userId: string) {
  return getDb().select({ goal: goals, areaName: areas.name }).from(goals)
    .leftJoin(areas, and(eq(areas.id, goals.areaId), eq(areas.userId, userId)));
}

function selectGoalProjectRows(userId: string) {
  return getDb().select({ goalId: goalProjects.goalId, id: projects.id, name: projects.name })
    .from(goalProjects).innerJoin(projects, and(eq(projects.id, goalProjects.projectId), eq(projects.userId, userId), isNull(projects.deletedAt)));
}

function toGoalSummary(
  { goal, areaName }: { goal: typeof goals.$inferSelect; areaName: string | null },
  linkedProjects: GoalSummary["projects"],
): GoalSummary {
  return {
    id: goal.id, title: goal.title, description: goal.description, areaId: goal.areaId, areaName,
    dueOn: goal.dueOn, progressPercent: goal.progressPercent, status: goal.status as GoalSummary["status"],
    projects: linkedProjects,
  };
}

export async function listGoals(userId: string): Promise<GoalSummary[]> {
  const rows = await selectGoalRows(userId)
    .where(and(eq(goals.userId, userId), isNull(goals.deletedAt))).orderBy(asc(goals.createdAt));
  if (rows.length === 0) return [];

  const links = await selectGoalProjectRows(userId)
    .where(inArray(goalProjects.goalId, rows.map(({ goal }) => goal.id))).orderBy(asc(projects.name));
  const projectsByGoal = new Map<string, GoalSummary["projects"]>();
  for (const { goalId, id, name } of links) {
    const linkedProjects = projectsByGoal.get(goalId);
    if (linkedProjects) linkedProjects.push({ id, name });
    else projectsByGoal.set(goalId, [{ id, name }]);
  }
  return rows.map((row) => toGoalSummary(row, projectsByGoal.get(row.goal.id) ?? []));
}

export async function getGoal(userId: string, goalId: string): Promise<GoalSummary> {
  // Keep the same exact match against the canonical IDs returned by PostgreSQL.
  if (goalId.length !== 36 || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(goalId)) throw notFound();
  const [row] = await selectGoalRows(userId)
    .where(and(eq(goals.id, goalId), eq(goals.userId, userId), isNull(goals.deletedAt))).limit(1);
  if (!row) throw notFound();
  const links = await selectGoalProjectRows(userId)
    .where(eq(goalProjects.goalId, goalId)).orderBy(asc(projects.name));
  return toGoalSummary(row, links.map(({ id, name }) => ({ id, name })));
}

async function assertReferences(tx: Transaction, userId: string, input: UpdateGoalInput) {
  if (input.areaId) {
    const [area] = await tx.select({ id: areas.id }).from(areas).where(and(eq(areas.id, input.areaId), eq(areas.userId, userId), isNull(areas.archivedAt))).limit(1);
    if (!area) throw new PublicHttpError(400, "INVALID_GOAL_AREA", "연결할 영역을 사용할 수 없습니다.");
  }
  if (input.projectIds?.length) {
    const owned = await tx.select({ id: projects.id }).from(projects).where(and(inArray(projects.id, input.projectIds), eq(projects.userId, userId), isNull(projects.deletedAt)));
    if (owned.length !== input.projectIds.length) throw new PublicHttpError(400, "INVALID_GOAL_PROJECT", "연결할 프로젝트를 사용할 수 없습니다.");
  }
}
export async function createGoal(userId: string, input: CreateGoalInput) {
  const id = await getDb().transaction(async (tx) => {
    await assertReferences(tx, userId, input);
    const { projectIds, ...values } = input;
    const [goal] = await tx.insert(goals).values({ ...values, userId }).returning({ id: goals.id });
    if (projectIds.length) await tx.insert(goalProjects).values(projectIds.map((projectId) => ({ goalId: goal.id, projectId })));
    return goal.id;
  });
  return getGoal(userId, id);
}
export async function updateGoal(userId: string, goalId: string, input: UpdateGoalInput) {
  await getDb().transaction(async (tx) => {
    const [existing] = await tx.select({ id: goals.id }).from(goals).where(and(eq(goals.id, goalId), eq(goals.userId, userId), isNull(goals.deletedAt))).limit(1).for("update");
    if (!existing) throw notFound();
    await assertReferences(tx, userId, input);
    const { projectIds, ...values } = input;
    await tx.update(goals).set({ ...values, updatedAt: new Date() }).where(eq(goals.id, goalId));
    if (projectIds !== undefined) {
      await tx.delete(goalProjects).where(eq(goalProjects.goalId, goalId));
      if (projectIds.length) await tx.insert(goalProjects).values(projectIds.map((projectId) => ({ goalId, projectId })));
    }
  });
  return getGoal(userId, goalId);
}
export async function deleteGoal(userId: string, goalId: string) {
  const [goal] = await getDb().update(goals).set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(goals.id, goalId), eq(goals.userId, userId), isNull(goals.deletedAt))).returning({ id: goals.id });
  if (!goal) throw notFound();
  return goal;
}
