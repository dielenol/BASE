import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { tasks, users } from "@/db/schema";
import { getLearningOverview } from "@/modules/learning/overview";
import { planLearningTask } from "@/modules/learning/planning";
import { users as profiles, studySessions, lessonProgress, codingTestAttempts } from "@learning/lib/db/schema";

const owner = randomUUID();
const stranger = randomUUID();
beforeAll(async () => {
  await getDb().insert(users).values([
    { id: owner, email: `learning-plan-${owner}@life-os.local` },
    { id: stranger, email: `learning-plan-${stranger}@life-os.local` },
  ]);
});
afterAll(async () => {
  await getDb().delete(users).where(eq(users.id, owner));
  await getDb().delete(users).where(eq(users.id, stranger));
  await getPool().end();
});

describe("learning in the Life OS daily flow", () => {
  const input = { lessonSlug: "semantic-html", plannedOn: "2026-09-08", durationMinutes: 40 };
  const lesson = { slug: "semantic-html", title: "시맨틱 HTML" };
  it("deduplicates concurrent lesson plans without writing learning completion", async () => {
    const results = await Promise.all([
      planLearningTask(owner, input, lesson, "2026-09-08"),
      planLearningTask(owner, input, lesson, "2026-09-08"),
    ]);
    expect(results[0].taskId).toBe(results[1].taskId);
    expect(results.map((result) => result.reused).sort()).toEqual([false, true]);
    const rows = await getDb().select().from(tasks).where(eq(tasks.userId, owner));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ plannedOn: input.plannedOn, durationMinutes: 40, status: "active" });
    expect(rows[0].notes).toContain("/learning/learn/semantic-html");
    expect(await getDb().select().from(profiles).where(eq(profiles.id, owner))).toHaveLength(0);
    await getDb().update(tasks).set({ status: "done" }).where(eq(tasks.id, rows[0].id));
    expect(await getDb().select().from(lessonProgress).where(eq(lessonProgress.userId, owner))).toHaveLength(0);
  });
  it("keeps another user's plan separate and rejects past dates", async () => {
    const other = await planLearningTask(stranger, input, lesson, "2026-09-08");
    const [task] = await getDb().select().from(tasks).where(eq(tasks.id, other.taskId));
    expect(task.userId).toBe(stranger);
    await expect(planLearningTask(owner, { ...input, plannedOn: "2026-09-07" }, lesson, "2026-09-08")).rejects.toMatchObject({ code: "PAST_LEARNING_PLAN" });
  });
  it("aggregates only the requested owner's selected week and latest coding review", async () => {
    await getDb().insert(profiles).values([{ id: owner, weeklyGoalMinutes: 120 }, { id: stranger }]);
    await getDb().insert(studySessions).values([
      { userId: owner, durationMinutes: 40, studiedOn: "2026-09-07", activityType: "practice" },
      { userId: owner, durationMinutes: 20, studiedOn: "2026-09-13", activityType: "theory" },
      { userId: owner, durationMinutes: 90, studiedOn: "2026-09-14", activityType: "theory" },
      { userId: stranger, durationMinutes: 200, studiedOn: "2026-09-08", activityType: "theory" },
    ]);
    await getDb().insert(lessonProgress).values([
      { userId: owner, lessonId: "one", status: "completed", reviewDueAt: new Date("2026-09-07T00:00:00Z") },
      { userId: owner, lessonId: "unfinished", status: "in_progress", reviewDueAt: new Date("2026-09-01T00:00:00Z") },
      { userId: stranger, lessonId: "other-owner", status: "completed", reviewDueAt: new Date("2026-09-01T00:00:00Z") },
    ]);
    const coding = { userId: owner, unitId: "unit-01", problemId: "problem-01", result: "solved" as const, language: "typescript", durationMinutes: 20, approach: "확인", timeComplexity: "O(n)", spaceComplexity: "O(1)", testEvidence: "확인", reflection: "확인" };
    await getDb().insert(codingTestAttempts).values([
      { ...coding, idempotencyKey: randomUUID(), createdAt: new Date("2026-09-01T00:00:00Z"), reviewDueAt: new Date("2026-09-02T00:00:00Z") },
      { ...coding, idempotencyKey: randomUUID(), createdAt: new Date("2026-09-08T00:00:00Z"), reviewDueAt: new Date("2026-09-15T00:00:00Z") },
    ]);
    const summary = await getLearningOverview(owner, "Asia/Seoul", new Date("2026-09-08T12:00:00Z"));
    expect(summary).toMatchObject({ started: true, weekStart: "2026-09-07", minutes: 60, goalMinutes: 120, dueLessons: 1, dueCoding: 0 });
    const priorWeek = await getLearningOverview(owner, "Asia/Seoul", new Date("2026-09-08T12:00:00Z"), "2026-08-31");
    expect(priorWeek.minutes).toBe(0);
    expect(await getDb().select().from(tasks).where(and(eq(tasks.userId, owner), eq(tasks.status, "done")))).toHaveLength(1);
  });
});
