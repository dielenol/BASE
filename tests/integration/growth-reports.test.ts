import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { goals, habitTargets, ledgerEntries, learningProfiles, learningStudySessions, projects, taskSeries, tasks, users } from "@/db/schema";
import { createGoal, deleteGoal, getGoal, updateGoal } from "@/modules/goals/repository";
import { createGoalSchema } from "@/modules/goals/schemas";
import { createHabit, deleteHabit, listHabits, listHabitSeries, readHabitCompletions, updateHabit } from "@/modules/habits/repository";
import { getProgressReport } from "@/modules/reports/repository";
const now = new Date("2026-10-13T03:00:00Z");
let owner: string;
let stranger: string;
beforeAll(async () => {
  const rows = await getDb().insert(users).values([{ email: `growth-owner-${randomUUID()}@life-os.local` }, { email: `growth-stranger-${randomUUID()}@life-os.local` }]).returning();
  owner = rows[0].id; stranger = rows[1].id;
});
afterAll(async () => { await getDb().delete(users).where(inArray(users.id, [owner, stranger])); await getPool().end(); });
async function seriesFor(userId: string, title = "실제 습관") {
  const [series] = await getDb().insert(taskSeries).values({ userId, title, rrule: "FREQ=DAILY", startsAt: new Date("2026-10-12T00:00:00Z"), timeZone: "Asia/Seoul" }).returning();
  return series;
}
describe("goal/habit ownership and canonical reports", () => {
  it("guards multi-project links, preserves manual status, and deletes only goal metadata", async () => {
    const own = await getDb().insert(projects).values([{ userId: owner, name: "첫 프로젝트" }, { userId: owner, name: "둘째 프로젝트" }]).returning();
    const [foreign] = await getDb().insert(projects).values({ userId: stranger, name: "다른 사용자의 프로젝트" }).returning();
    await expect(createGoal(owner, createGoalSchema.parse({ title: "잘못된 연결", projectIds: [foreign.id] }))).rejects.toMatchObject({ code: "INVALID_GOAL_PROJECT" });
    const goal = await createGoal(owner, createGoalSchema.parse({ title: "수동 목표", projectIds: own.map((row) => row.id) }));
    expect(goal.projects).toHaveLength(2);
    await expect(getGoal(stranger, goal.id)).rejects.toMatchObject({ code: "GOAL_NOT_FOUND" });
    const updated = await updateGoal(owner, goal.id, { progressPercent: 100 });
    expect(updated.status).toBe("active");
    await deleteGoal(owner, goal.id);
    expect(await getDb().select().from(projects).where(inArray(projects.id, own.map((row) => row.id)))).toHaveLength(2);
  });
  it("counts actual root local completion days, reflects undo and schedules targets next week", async () => {
    const series = await seriesFor(owner);
    const foreignSeries = await seriesFor(stranger);
    const foreignGoal = await createGoal(stranger, createGoalSchema.parse({ title: "다른 목표" }));
    await expect(createHabit(owner, "Asia/Seoul", { seriesId: foreignSeries.id, goalId: null, targetDays: 3 }, now)).rejects.toMatchObject({ code: "INVALID_HABIT_SERIES" });
    await expect(createHabit(owner, "Asia/Seoul", { seriesId: series.id, goalId: foreignGoal.id, targetDays: 3 }, now)).rejects.toMatchObject({ code: "INVALID_HABIT_GOAL" });
    const habit = await createHabit(owner, "Asia/Seoul", { seriesId: series.id, goalId: null, targetDays: 3 }, now);
    await expect(createHabit(owner, "Asia/Seoul", { seriesId: series.id, goalId: null, targetDays: 3 }, now)).rejects.toMatchObject({ code: "HABIT_SERIES_ALREADY_LINKED" });
    const roots = await getDb().insert(tasks).values([
      { userId: owner, seriesId: series.id, title: "첫 완료", status: "done", completedAt: new Date("2026-10-12T16:00:00Z"), seriesOccurrenceAt: new Date("2026-10-12T00:00:00Z") },
      { userId: owner, seriesId: series.id, title: "같은 날 완료", status: "done", completedAt: new Date("2026-10-13T01:00:00Z"), seriesOccurrenceAt: new Date("2026-10-13T00:00:00Z") },
      { userId: owner, seriesId: series.id, title: "삭제한 완료", status: "done", completedAt: new Date("2026-10-12T01:00:00Z"), deletedAt: now },
    ]).returning();
    await getDb().insert(tasks).values({ userId: owner, seriesId: series.id, title: "하위 완료", parentTaskId: roots[0].id, status: "done", completedAt: new Date("2026-10-12T01:00:00Z") });
    await updateHabit(owner, habit.id, "Asia/Seoul", { targetDays: 5 }, now);
    const rows = await listHabits(owner, "Asia/Seoul", now, false);
    expect(rows.find((row) => row.id === habit.id)).toMatchObject({ targetDays: 3, nextTargetDays: 5, completedDates: ["2026-10-13"] });
    expect(await getDb().select().from(habitTargets).where(eq(habitTargets.habitId, habit.id))).toHaveLength(2);
    await getDb().update(tasks).set({ status: "active", completedAt: null }).where(inArray(tasks.id, roots.slice(0, 2).map((row) => row.id)));
    expect((await listHabits(owner, "Asia/Seoul", now, false)).find((row) => row.id === habit.id)?.completedDates).toEqual([]);
    await deleteHabit(owner, habit.id, now);
    expect((await getDb().select().from(taskSeries).where(eq(taskSeries.id, series.id)))[0].isActive).toBe(true);
    expect((await listHabitSeries(owner)).some((row) => row.id === series.id)).toBe(true);
    const restored = await createHabit(owner, "Asia/Seoul", { seriesId: series.id, goalId: null, targetDays: 4 }, now);
    expect(restored.id).toBe(habit.id);
    expect((await listHabits(owner, "Asia/Seoul", now, false)).find((row) => row.id === habit.id)).toMatchObject({ archived: false, targetDays: 4, nextTargetDays: 5 });
  });
  it("retains habit history before archive while keeping the repeating series active", async () => {
    const series = await seriesFor(owner, "보관한 습관");
    const habit = await createHabit(owner, "Asia/Seoul", { seriesId: series.id, goalId: null, targetDays: 3 }, now);
    await getDb().insert(tasks).values([
      { userId: owner, seriesId: series.id, title: "보관 전 완료", status: "done", completedAt: new Date("2026-10-12T01:00:00Z") },
      { userId: owner, seriesId: series.id, title: "보관 이후 반복 완료", status: "done", completedAt: new Date("2026-10-14T01:00:00Z") },
    ]);
    await updateHabit(owner, habit.id, "Asia/Seoul", { archived: true }, now);
    const actual = (await readHabitCompletions(owner, "Asia/Seoul", "2026-10-12", "2026-10-19")).filter((row) => row.habitId === habit.id);
    expect(actual.map((row) => row.day)).toEqual(["2026-10-12"]);
    expect((await getDb().select().from(taskSeries).where(eq(taskSeries.id, series.id)))[0].isActive).toBe(true);
  });
  it("separates task estimates, actual study and ledger inclusion within equal local ranges", async () => {
    const reportOwner = (await getDb().insert(users).values({ email: `report-${randomUUID()}@life-os.local` }).returning())[0];
    try {
      await getDb().insert(learningProfiles).values({ id: reportOwner.id });
      await getDb().insert(learningStudySessions).values({ userId: reportOwner.id, activityType: "lesson", durationMinutes: 45, studiedOn: "2026-10-13" });
      await getDb().insert(tasks).values([
        { userId: reportOwner.id, title: "실제 완료", status: "done", completedAt: now, durationMinutes: 20 },
        { userId: reportOwner.id, title: "되돌린 완료", status: "active", completedAt: now, durationMinutes: 90 },
        { userId: reportOwner.id, title: "이전 완료", status: "done", completedAt: new Date("2026-10-10T01:00:00Z"), durationMinutes: 10 },
      ]);
      await getDb().insert(ledgerEntries).values([
        { id: randomUUID(), userId: reportOwner.id, title: "포함 지출", amount: 1000, kind: "expense", cadence: "variable", category: "개인 식비/카페", date: "2026-10-13", repeat: "none", account: "현금", aggregationStatus: "included" },
        { id: randomUUID(), userId: reportOwner.id, title: "검토 지출", amount: 9000, kind: "expense", cadence: "variable", category: "개인 식비/카페", date: "2026-10-13", repeat: "none", account: "현금", aggregationStatus: "review" },
      ]);
      const report = await getProgressReport(reportOwner.id, "Asia/Seoul", "weekly", now);
      expect(report.current.metrics).toMatchObject({ completedTasks: 1, estimatedTaskMinutes: 20, studyMinutes: 45, expense: 1000 });
      expect(report.previous.metrics).toMatchObject({ completedTasks: 1, estimatedTaskMinutes: 10, studyMinutes: 0 });
      expect(report.current.sources.tasks[0].href).toContain("taskId=");
      expect(report.current.availability.studyMinutes).toBe(true);
      expect(report.previous.availability.studyMinutes).toBe(false);
      expect(report.current.availability.income).toBe(true);
      expect(report.current.metrics.income).toBe(0);
      expect(report.current.availability.habitDays).toBe(false);
    } finally { await getDb().delete(users).where(eq(users.id, reportOwner.id)); }
  });
  it("marks empty periods unavailable while retaining an explicitly recorded zero", async () => {
    const [user] = await getDb().insert(users).values({ email: `empty-report-${randomUUID()}@life-os.local` }).returning();
    try {
      const empty = await getProgressReport(user.id, "Asia/Seoul", "weekly", now);
      expect(Object.values(empty.current.availability).every((available) => !available)).toBe(true);
      await getDb().insert(ledgerEntries).values({ id: randomUUID(), userId: user.id, title: "금액 0 기록", amount: 0, kind: "income", cadence: "variable", category: "기타", date: "2026-10-13", repeat: "none", account: "현금", aggregationStatus: "included" });
      const zero = await getProgressReport(user.id, "Asia/Seoul", "weekly", now);
      expect(zero.current.availability.income).toBe(true);
      expect(zero.current.metrics.income).toBe(0);
    } finally { await getDb().delete(users).where(eq(users.id, user.id)); }
  });
  it("rejects strangers' goal and habit mutations without changing the owner state", async () => {
    const goal = await createGoal(owner, createGoalSchema.parse({ title: "소유한 목표" }));
    await expect(updateGoal(stranger, goal.id, { status: "completed" })).rejects.toMatchObject({ code: "GOAL_NOT_FOUND" });
    expect((await getDb().select().from(goals).where(eq(goals.id, goal.id)))[0].status).toBe("active");
    const series = await seriesFor(owner, "소유한 습관");
    const habit = await createHabit(owner, "Asia/Seoul", { seriesId: series.id, goalId: goal.id, targetDays: 2 }, now);
    await expect(updateHabit(stranger, habit.id, "Asia/Seoul", { archived: true }, now)).rejects.toMatchObject({ code: "HABIT_NOT_FOUND" });
  });
});
