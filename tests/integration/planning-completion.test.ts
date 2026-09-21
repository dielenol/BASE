import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { tasks, taskTags, users } from "@/db/schema";
import { createTag, deleteTag, listTaskPage, listTasks, listSchedulableTasks, updateTag } from "@/modules/tasks/repository";
import { completeWeeklyReview, createWeeklyFocusTask, getWeeklyReviewPageState, saveWeeklyReviewDraft } from "@/modules/reviews/repository";

afterAll(async () => { await getPool().end(); });

async function user() {
  const [row] = await getDb().insert(users).values({ email: `planning-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" }).returning();
  return row;
}

describe("planning completion", () => {
  it("sorts the complete collection before paging and keeps child tasks on their parent's page", async () => {
    const owner = await user();
    try {
      await getDb().insert(tasks).values(Array.from({ length: 205 }, (_, index) => ({ userId: owner.id, title: `목록 ${String(index).padStart(3, "0")}`, status: "active" as const, priority: 4, dueOn: "2026-10-10" })));
      const [parent] = await getDb().insert(tasks).values({ userId: owner.id, title: "먼저 마감", status: "active", priority: 0, dueOn: "2026-09-25" }).returning();
      const [child] = await getDb().insert(tasks).values({ userId: owner.id, title: "함께 볼 하위 작업", status: "active", parentTaskId: parent.id, dueOn: "2026-09-24" }).returning();
      const first = await listTaskPage(owner.id, { view: "all", sort: "due", pageSize: 1 });
      expect(first).toMatchObject({ total: 207, pageCount: 206, page: 1 });
      expect(first.tasks.map((task) => task.id)).toEqual([parent.id, child.id]);
      expect(first.hierarchyContext[child.id].parentTitle).toBe("먼저 마감");
      const last = await listTaskPage(owner.id, { view: "all", sort: "due", page: 206, pageSize: 1 });
      expect(last.tasks).toHaveLength(1);
      expect(last.hasMore).toBe(false);
      expect(await listSchedulableTasks(owner.id)).toHaveLength(207);
    } finally { await getDb().delete(users).where(eq(users.id, owner.id)); }
  });

  it("finds due-only work by range and scopes tag mutations and filtering to their owner", async () => {
    const owner = await user(); const stranger = await user();
    try {
      const tag = await createTag(owner.id, { name: "중요", color: "#2563eb" });
      const [due, planned, distant] = await getDb().insert(tasks).values([
        { userId: owner.id, title: "마감만 있음", dueOn: "2026-09-25", status: "active" as const },
        { userId: owner.id, title: "계획만 있음", plannedOn: "2026-09-25", status: "active" as const },
        { userId: owner.id, title: "먼 마감", dueOn: "2026-11-20", status: "active" as const },
      ]).returning();
      await getDb().insert(taskTags).values({ taskId: due.id, tagId: tag.id });
      const now = new Date("2026-09-22T06:00:00Z");
      expect((await listTasks(owner.id, { view: "upcoming", range: "7" }, now)).map((task) => task.id).sort()).toEqual([due.id, planned.id].sort());
      expect((await listTasks(owner.id, { view: "upcoming", range: "all", upcomingBy: "due" }, now)).map((task) => task.id).sort()).toEqual([due.id, distant.id].sort());
      expect((await listTaskPage(owner.id, { view: "all", tagId: tag.id })).tasks.map((task) => task.id)).toEqual([due.id]);
      expect((await listTaskPage(stranger.id, { view: "all", tagId: tag.id })).total).toBe(0);
      await expect(updateTag(stranger.id, tag.id, { name: "가로채기", color: "#ffffff" })).rejects.toMatchObject({ status: 404 });
      await expect(deleteTag(stranger.id, tag.id)).rejects.toMatchObject({ status: 404 });
      expect(await updateTag(owner.id, tag.id, { name: "우선", color: "#ffffff" })).toMatchObject({ name: "우선" });
      await deleteTag(owner.id, tag.id);
      expect(await getDb().select().from(taskTags).where(eq(taskTags.taskId, due.id))).toEqual([]);
    } finally { await getDb().delete(users).where(eq(users.id, owner.id)); await getDb().delete(users).where(eq(users.id, stranger.id)); }
  });

  it("creates one linked focus task across retries and shows its live attainment without changing review text", async () => {
    const owner = await user(); const stranger = await user();
    const now = new Date("2026-09-22T06:00:00Z");
    try {
      const values = { currentStep: 5, wentWell: "", blockers: "", focusItems: ["실행할 집중 과제", "둘째", "셋째"] as [string, string, string], baseUpdatedAt: null };
      const review = await saveWeeklyReviewDraft(owner.id, owner.timeZone, values, now);
      const [first, repeated] = await Promise.all([0, 1].map(() => createWeeklyFocusTask(owner.id, review.id, 0, review.updatedAt, owner.timeZone, now)));
      expect(first.focusTaskIds?.[0]).toBe(repeated.focusTaskIds?.[0]);
      const taskId = first.focusTaskIds![0]!;
      expect(await getDb().select().from(tasks).where(eq(tasks.userId, owner.id))).toHaveLength(1);
      await expect(createWeeklyFocusTask(stranger.id, review.id, 0, review.updatedAt)).rejects.toMatchObject({ status: 404 });
      await expect(saveWeeklyReviewDraft(stranger.id, stranger.timeZone, { ...values, focusTaskIds: [taskId, null, null] }, now)).rejects.toMatchObject({ code: "INVALID_FOCUS_TASK" });
      await getDb().update(tasks).set({ status: "done", completedAt: now }).where(eq(tasks.id, taskId));
      await completeWeeklyReview(owner.id, owner.timeZone, review.id, { ...values, baseUpdatedAt: first.updatedAt, focusTaskIds: first.focusTaskIds as [string | null, string | null, string | null] }, now);
      const state = await getWeeklyReviewPageState(owner.id, 1, "2026-09-28");
      expect(state.previousReview?.focusItems[0]).toBe("실행할 집중 과제");
      expect(state.previousReview?.focusTasks).toContainEqual(expect.objectContaining({ id: taskId, status: "done", deleted: false }));
    } finally { await getDb().delete(users).where(eq(users.id, owner.id)); await getDb().delete(users).where(eq(users.id, stranger.id)); }
  });
});
