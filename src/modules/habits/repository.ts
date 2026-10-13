import "server-only";
import { and, asc, eq, gte, inArray, isNull, lt, notInArray, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { goals, habits, habitTargets, taskSeries, tasks } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { startOfZonedDay } from "@/lib/time-zone";
import { getDateKey } from "@/modules/tasks/domain";
import { ensureRecurringTasksPrepared } from "@/modules/tasks/read-preparation";
import { distinctCompletionDates, effectiveHabitTarget, getHabitWeek } from "./domain";
import type { CreateHabitInput, UpdateHabitInput } from "./schemas";
import type { HabitSeriesOption, HabitSummary } from "./types";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
const missing = () => new PublicHttpError(404, "HABIT_NOT_FOUND", "습관을 찾을 수 없습니다.");
async function assertGoal(tx: Transaction, userId: string, goalId: string | null | undefined) {
  if (!goalId) return;
  const [goal] = await tx.select({ id: goals.id }).from(goals).where(and(eq(goals.id, goalId), eq(goals.userId, userId), isNull(goals.deletedAt))).limit(1);
  if (!goal) throw new PublicHttpError(400, "INVALID_HABIT_GOAL", "연결할 목표를 사용할 수 없습니다.");
}
export async function listHabitSeries(userId: string): Promise<HabitSeriesOption[]> {
  const linked = await getDb().select({ seriesId: habits.seriesId }).from(habits).where(and(eq(habits.userId, userId), isNull(habits.deletedAt)));
  const rows = await getDb().select({ id: taskSeries.id, title: taskSeries.title, rrule: taskSeries.rrule }).from(taskSeries).where(and(eq(taskSeries.userId, userId), eq(taskSeries.isActive, true))).orderBy(asc(taskSeries.title));
  return rows.filter((row) => !linked.some((habit) => habit.seriesId === row.id));
}
export async function listHabits(userId: string, timeZone: string, now = new Date(), prepare = true): Promise<HabitSummary[]> {
  if (prepare) await ensureRecurringTasksPrepared(userId, now);
  const { weekStart, nextWeekStart } = getHabitWeek(now, timeZone);
  const today = getDateKey(now, timeZone);
  const rows = await getDb().select({ habit: habits, series: taskSeries, goalTitle: goals.title }).from(habits)
    .innerJoin(taskSeries, and(eq(taskSeries.id, habits.seriesId), eq(taskSeries.userId, userId)))
    .leftJoin(goals, and(eq(goals.id, habits.goalId), eq(goals.userId, userId), isNull(goals.deletedAt)))
    .where(and(eq(habits.userId, userId), isNull(habits.deletedAt))).orderBy(asc(habits.createdAt));
  if (!rows.length) return [];
  const [targets, occurrences] = await Promise.all([
    getDb().select().from(habitTargets).where(and(eq(habitTargets.userId, userId), inArray(habitTargets.habitId, rows.map(({ habit }) => habit.id)))),
    getDb().select({ id: tasks.id, seriesId: tasks.seriesId, title: tasks.title, status: tasks.status, plannedOn: tasks.plannedOn, seriesOccurrenceAt: tasks.seriesOccurrenceAt, parentTaskId: tasks.parentTaskId, deletedAt: tasks.deletedAt, completedAt: tasks.completedAt }).from(tasks)
      .where(and(
        eq(tasks.userId, userId), inArray(tasks.seriesId, rows.map(({ habit }) => habit.seriesId)),
        isNull(tasks.parentTaskId), isNull(tasks.deletedAt),
        or(notInArray(tasks.status, ["done", "canceled", "skipped"]), and(
          gte(tasks.completedAt, startOfZonedDay(weekStart, timeZone)),
          lt(tasks.completedAt, startOfZonedDay(nextWeekStart, timeZone)),
        )),
      )),
  ]);
  return rows.map(({ habit, series, goalTitle }) => {
    const records = occurrences.filter((row) => row.seriesId === habit.seriesId);
    const history = targets.filter((row) => row.habitId === habit.id);
    const available = records.filter((row) => !["done", "canceled", "skipped"].includes(row.status) &&
      (row.seriesOccurrenceAt ? getDateKey(row.seriesOccurrenceAt, timeZone) <= today : Boolean(row.plannedOn && row.plannedOn <= today)))
      .sort((a, b) => (a.seriesOccurrenceAt?.getTime() ?? 0) - (b.seriesOccurrenceAt?.getTime() ?? 0))[0];
    const doneToday = records.filter((row) => row.status === "done" && row.completedAt && getDateKey(row.completedAt, timeZone) === today)
      .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())[0];
    const task = available ?? doneToday;
    return { id: habit.id, seriesId: habit.seriesId, title: series.title, rrule: series.rrule, startsOn: getDateKey(series.startsAt, series.timeZone), goalId: goalTitle ? habit.goalId : null, goalTitle,
      archived: Boolean(habit.archivedAt), seriesActive: series.isActive,
      weekStart, nextWeekStart, targetDays: effectiveHabitTarget(history, weekStart), nextTargetDays: effectiveHabitTarget(history, nextWeekStart),
      completedDates: distinctCompletionDates(records, timeZone, weekStart, nextWeekStart),
      todayTask: task ? { id: task.id, title: task.title, done: task.status === "done" } : null };
  });
}
export async function createHabit(userId: string, timeZone: string, input: CreateHabitInput, now = new Date()) {
  const { weekStart } = getHabitWeek(now, timeZone);
  return getDb().transaction(async (tx) => {
    // Lock the canonical series: concurrent links serialize before checking the unique relation.
    const [series] = await tx.select({ id: taskSeries.id }).from(taskSeries).where(and(eq(taskSeries.id, input.seriesId), eq(taskSeries.userId, userId), eq(taskSeries.isActive, true))).limit(1).for("update");
    if (!series) throw new PublicHttpError(400, "INVALID_HABIT_SERIES", "사용 중인 내 반복 작업만 습관으로 연결할 수 있습니다.");
    const [existing] = await tx.select().from(habits).where(eq(habits.seriesId, input.seriesId)).limit(1).for("update");
    if (existing && (!existing.deletedAt || existing.userId !== userId)) throw new PublicHttpError(409, "HABIT_SERIES_ALREADY_LINKED", "이미 습관으로 연결한 반복 작업입니다.");
    await assertGoal(tx, userId, input.goalId);
    if (existing) {
      await tx.update(habits).set({ deletedAt: null, archivedAt: null, goalId: input.goalId, updatedAt: now }).where(and(eq(habits.id, existing.id), eq(habits.userId, userId)));
      await tx.insert(habitTargets).values({ userId, habitId: existing.id, weekStart, targetDays: input.targetDays })
        .onConflictDoUpdate({ target: [habitTargets.habitId, habitTargets.weekStart], set: { targetDays: input.targetDays, updatedAt: now } });
      return { id: existing.id, restored: true };
    }
    const [habit] = await tx.insert(habits).values({ userId, seriesId: input.seriesId, goalId: input.goalId }).returning({ id: habits.id });
    await tx.insert(habitTargets).values({ userId, habitId: habit.id, weekStart, targetDays: input.targetDays });
    return habit;
  });
}
export async function updateHabit(userId: string, habitId: string, timeZone: string, input: UpdateHabitInput, now = new Date()) {
  const { nextWeekStart } = getHabitWeek(now, timeZone);
  return getDb().transaction(async (tx) => {
    const [habit] = await tx.select({ id: habits.id }).from(habits).where(and(eq(habits.id, habitId), eq(habits.userId, userId), isNull(habits.deletedAt))).limit(1).for("update");
    if (!habit) throw missing();
    await assertGoal(tx, userId, input.goalId);
    await tx.update(habits).set({ ...(input.goalId !== undefined ? { goalId: input.goalId } : {}), ...(input.archived !== undefined ? { archivedAt: input.archived ? now : null } : {}), updatedAt: now }).where(eq(habits.id, habitId));
    if (input.targetDays !== undefined) await tx.insert(habitTargets).values({ userId, habitId, weekStart: nextWeekStart, targetDays: input.targetDays })
      .onConflictDoUpdate({ target: [habitTargets.habitId, habitTargets.weekStart], set: { targetDays: input.targetDays, updatedAt: now } });
    return { id: habitId, effectiveWeekStart: input.targetDays !== undefined ? nextWeekStart : null };
  });
}
export async function deleteHabit(userId: string, habitId: string, now = new Date()) {
  const [habit] = await getDb().update(habits).set({ deletedAt: now, updatedAt: now })
    .where(and(eq(habits.id, habitId), eq(habits.userId, userId), isNull(habits.deletedAt))).returning({ id: habits.id });
  if (!habit) throw missing();
  return habit;
}
export async function readHabitCompletions(userId: string, timeZone: string, start: string, exclusiveEnd: string) {
  const rows = await getDb().select({ habitId: habits.id, title: taskSeries.title, taskId: tasks.id, completedAt: tasks.completedAt }).from(habits)
    .innerJoin(taskSeries, and(eq(taskSeries.id, habits.seriesId), eq(taskSeries.userId, userId)))
    .innerJoin(tasks, and(eq(tasks.seriesId, habits.seriesId), eq(tasks.userId, userId), isNull(tasks.parentTaskId), isNull(tasks.deletedAt), eq(tasks.status, "done"), gte(tasks.completedAt, startOfZonedDay(start, timeZone)), lt(tasks.completedAt, startOfZonedDay(exclusiveEnd, timeZone))))
    .where(and(eq(habits.userId, userId), isNull(habits.deletedAt), or(isNull(habits.archivedAt), lt(tasks.completedAt, habits.archivedAt))));
  const distinct = new Map<string, { habitId: string; title: string; taskId: string; day: string }>();
  for (const row of rows) { const day = getDateKey(row.completedAt!, timeZone); distinct.set(`${row.habitId}:${day}`, { habitId: row.habitId, title: row.title, taskId: row.taskId, day }); }
  return [...distinct.values()].sort((a, b) => a.day.localeCompare(b.day) || a.habitId.localeCompare(b.habitId));
}

export async function readHabitCompletionDays(userId: string, timeZone: string, start: string, exclusiveEnd: string) { return (await readHabitCompletions(userId, timeZone, start, exclusiveEnd)).length; }
