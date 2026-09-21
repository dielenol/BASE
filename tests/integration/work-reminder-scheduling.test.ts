import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { notificationJobs, projects, pushSubscriptions, tasks, users } from "@/db/schema";
import { ensureNotificationDefaultsAndSchedulesInTransaction, getNotificationOverview, rebuildNotificationSchedulesInTransaction, retryNotificationJob, updateNotificationPreference } from "@/modules/notifications/repository";
import { createProject, createTask, softDeleteProject, softDeleteTask, softDeleteTasksBulk, updateProject, updateTask, updateTasksBulk } from "@/modules/tasks/repository";
import { createRecurringSeries } from "@/modules/tasks/recurrence";
import { createTaskSchema } from "@/modules/tasks/schemas";
import { getDateKey } from "@/modules/tasks/domain";

const { wake } = vi.hoisted(() => ({ wake: vi.fn(async () => ({ status: "disabled" as const })) }));
vi.mock("@/modules/notifications/wake", () => ({ scheduleWorkerWake: wake }));

const now = new Date("2035-01-01T00:00:00Z");
afterAll(async () => { await getPool().end(); });

describe("daily work reminders", () => {
  it("reschedules source mutations immediately, preserves other sources, and wakes only after commit", async () => {
    const [owner] = await getDb().insert(users).values({ email: `work-mutations-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" }).returning();
    const at = new Date();
    const today = getDateKey(at, owner.timeZone);
    const sourceJobs = (sourceId: string) => getDb().select().from(notificationJobs).where(and(eq(notificationJobs.userId, owner.id), eq(notificationJobs.sourceId, sourceId)));
    const pending = async (sourceId: string) => (await sourceJobs(sourceId)).filter((job) => job.status === "pending");
    try {
      await getDb().insert(pushSubscriptions).values({ userId: owner.id, endpoint: `https://push.example.invalid/${randomUUID()}`, p256dh: "key", auth: "auth" });
      await updateNotificationPreference(owner.id, { kind: "task_due", enabled: true, localTime: "09:00" }, at);
      await updateNotificationPreference(owner.id, { kind: "project_review", enabled: true, localTime: "10:00" }, at);
      const observedCommittedCounts: number[] = [];
      wake.mockImplementation(async () => {
        observedCommittedCounts.push((await getDb().select().from(notificationJobs).where(eq(notificationJobs.userId, owner.id))).length);
        return { status: "disabled" as const };
      });
      const parent = await createTask(owner.id, createTaskSchema.parse({ title: "마감 변경", dueOn: today, status: "active" }));
      expect(await pending(parent.id)).toHaveLength(2);
      expect(observedCommittedCounts[0]).toBe(2);
      const child = await createTask(owner.id, createTaskSchema.parse({ title: "상속된 마감", parentTaskId: parent.id, status: "active" }));
      const distant = await createTask(owner.id, createTaskSchema.parse({ title: "미래 마감", dueOn: "2199-01-01", status: "active" }));
      const untouchedJobs = await pending(child.id);
      const wakesBeforeTitle = observedCommittedCounts.length;
      await updateTask(owner.id, parent.id, { title: "제목만 변경" });
      expect(observedCommittedCounts).toHaveLength(wakesBeforeTitle);
      await updateTask(owner.id, parent.id, { dueOn: "2199-01-01" });
      expect(await pending(parent.id)).toHaveLength(0);
      expect(await pending(child.id)).toEqual(untouchedJobs);
      await updateTasksBulk(owner.id, [parent.id, distant.id], { dueOn: today });
      expect(await pending(parent.id)).toHaveLength(2);
      expect(await pending(distant.id)).toHaveLength(2);
      await updateTask(owner.id, parent.id, { status: "done" });
      expect(await pending(parent.id)).toHaveLength(0);
      expect(await pending(child.id)).toHaveLength(0);
      await updateTask(owner.id, parent.id, { status: "active" });
      expect(await pending(child.id)).toHaveLength(2);
      expect(await sourceJobs(parent.id)).toHaveLength(2);
      await softDeleteTasksBulk(owner.id, [distant.id]);
      expect(await pending(distant.id)).toHaveLength(0);
      await updateTask(owner.id, distant.id, { restore: true });
      expect(await pending(distant.id)).toHaveLength(2);
      await softDeleteTask(owner.id, parent.id);
      expect(await pending(child.id)).toHaveLength(0);
      await updateTask(owner.id, parent.id, { restore: true });
      expect(await pending(child.id)).toHaveLength(2);

      const project = await createProject(owner.id, { name: "검토 변경", color: "#2563eb", reviewIntervalDays: 7 });
      await getDb().update(projects).set({ createdAt: new Date(at.getTime() - 10 * 86_400_000) }).where(eq(projects.id, project.id));
      await updateProject(owner.id, project.id, { reviewIntervalDays: 3 });
      expect(await pending(project.id)).toHaveLength(2);
      await updateProject(owner.id, project.id, { reviewed: true });
      expect(await pending(project.id)).toHaveLength(0);
      await getDb().update(projects).set({ lastReviewedAt: new Date(at.getTime() - 10 * 86_400_000) }).where(eq(projects.id, project.id));
      await updateProject(owner.id, project.id, { reviewIntervalDays: 2 });
      expect(await pending(project.id)).toHaveLength(2);
      await softDeleteProject(owner.id, project.id);
      expect(await pending(project.id)).toHaveLength(0);
      await getDb().transaction((tx) => rebuildNotificationSchedulesInTransaction(tx, owner.id));
      expect(await pending(project.id)).toHaveLength(0);
      await updateProject(owner.id, project.id, { restore: true });
      expect(await pending(project.id)).toHaveLength(2);
      expect(await sourceJobs(project.id)).toHaveLength(2);
      wake.mockRejectedValueOnce(new Error("worker unavailable"));
      await expect(updateTask(owner.id, parent.id, { dueOn: null })).resolves.toMatchObject({ dueOn: null });
      expect(await pending(parent.id)).toHaveLength(0);
    } finally {
      wake.mockImplementation(async () => ({ status: "disabled" as const }));
      await getDb().delete(users).where(eq(users.id, owner.id));
    }
  });

  it("queues newly generated recurring tasks and their dated children before returning", async () => {
    const [owner] = await getDb().insert(users).values({ email: `work-recurring-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" }).returning();
    const today = getDateKey(new Date(), owner.timeZone);
    try {
      await getDb().insert(pushSubscriptions).values({ userId: owner.id, endpoint: `https://push.example.invalid/${randomUUID()}`, p256dh: "key", auth: "auth" });
      await updateNotificationPreference(owner.id, { kind: "task_due", enabled: true, localTime: "09:00" });
      const root = await createTask(owner.id, createTaskSchema.parse({ title: "반복 마감", plannedOn: today, dueOn: today, status: "active" }));
      await createTask(owner.id, createTaskSchema.parse({ title: "반복 하위 마감", parentTaskId: root.id, status: "active" }));
      const { series } = await createRecurringSeries(owner.id, { sourceTaskId: root.id, frequency: "daily", startsOn: today, interval: 1, timeZone: owner.timeZone, weekdays: [] }, owner.timeZone);
      await updateTask(owner.id, root.id, { status: "done" });
      const nextTasks = await getDb().select().from(tasks).where(and(eq(tasks.seriesId, series.id), eq(tasks.status, "active")));
      expect(nextTasks).toHaveLength(2);
      const jobs = await getDb().select().from(notificationJobs).where(and(eq(notificationJobs.userId, owner.id), eq(notificationJobs.kind, "task_due"), eq(notificationJobs.status, "pending")));
      expect(new Set(jobs.map((job) => job.sourceId))).toEqual(new Set(nextTasks.map((task) => task.id)));
      await updateTask(owner.id, root.id, { status: "active" });
      const afterReopen = await getDb().select().from(notificationJobs).where(and(eq(notificationJobs.userId, owner.id), eq(notificationJobs.status, "pending")));
      expect(afterReopen.some((job) => nextTasks.some((task) => task.id === job.sourceId))).toBe(false);
      expect(afterReopen.some((job) => job.sourceId === root.id)).toBe(true);
    } finally { await getDb().delete(users).where(eq(users.id, owner.id)); }
  });

  it("defaults to disabled, schedules only due sources, and never reopens a dispatched daily key after setting changes", async () => {
    const [owner] = await getDb().insert(users).values({ email: `work-reminders-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" }).returning();
    try {
      await getDb().insert(pushSubscriptions).values({ userId: owner.id, endpoint: `https://push.example.invalid/${randomUUID()}`, p256dh: "key", auth: "auth" });
      const [due] = await getDb().insert(tasks).values([
        { userId: owner.id, title: "마감만 있는 작업", status: "active" as const, dueOn: "2035-01-01" },
        { userId: owner.id, title: "이미 완료", status: "done" as const, dueOn: "2034-12-31", completedAt: now },
        { userId: owner.id, title: "먼 마감", status: "active" as const, dueOn: "2035-02-01" },
      ]).returning();
      const [project] = await getDb().insert(projects).values({ userId: owner.id, name: "아직 검토하지 않은 프로젝트", status: "on_hold", reviewIntervalDays: 7, createdAt: new Date("2034-12-20T00:00:00Z") }).returning();
      await getDb().transaction((tx) => ensureNotificationDefaultsAndSchedulesInTransaction(tx, owner.id, now));
      expect((await getNotificationOverview(owner.id, now)).preferences).toMatchObject({ taskDue: { enabled: false, localTime: "09:00" }, projectReview: { enabled: false, localTime: "10:00" } });
      const workJobs = () => getDb().select().from(notificationJobs).where(and(eq(notificationJobs.userId, owner.id), inArray(notificationJobs.kind, ["task_due", "project_review"])));
      expect(await workJobs()).toHaveLength(0);
      await updateNotificationPreference(owner.id, { kind: "task_due", enabled: true, localTime: "09:00" }, now);
      await updateNotificationPreference(owner.id, { kind: "project_review", enabled: true, localTime: "10:00" }, now);
      const initial = await workJobs();
      expect(initial).toHaveLength(4);
      expect(new Set(initial.map((row) => row.sourceId))).toEqual(new Set([due.id, project.id]));
      const today = initial.find((row) => row.scheduleKey === `task_due:${due.id}:2035-01-01`)!;
      expect(today.scheduledAt).toEqual(now);
      await updateNotificationPreference(owner.id, { kind: "task_due", enabled: true, localTime: "10:00" }, now);
      expect((await workJobs()).find((row) => row.id === today.id)).toMatchObject({ scheduledAt: new Date("2035-01-01T01:00:00Z"), revision: today.revision + 1 });
      await getDb().update(notificationJobs).set({ status: "sent", attempts: 1, completedAt: now }).where(eq(notificationJobs.id, today.id));
      await updateNotificationPreference(owner.id, { kind: "task_due", enabled: false, localTime: "11:00" }, now);
      expect((await workJobs()).filter((row) => row.kind === "task_due").map((row) => row.status).sort()).toEqual(["canceled", "sent"]);
      await updateNotificationPreference(owner.id, { kind: "task_due", enabled: true, localTime: "11:00" }, now);
      expect((await workJobs()).find((row) => row.id === today.id)).toMatchObject({ status: "sent", scheduledAt: new Date("2035-01-01T01:00:00Z") });
      expect(await workJobs()).toHaveLength(4);

      await getDb().update(projects).set({ lastReviewedAt: now }).where(eq(projects.id, project.id));
      await getDb().update(tasks).set({ status: "done", completedAt: now }).where(eq(tasks.id, due.id));
      await getDb().transaction((tx) => rebuildNotificationSchedulesInTransaction(tx, owner.id, now));
      expect((await workJobs()).filter((row) => row.status === "pending")).toHaveLength(0);
      await getDb().update(notificationJobs).set({ status: "dead" }).where(eq(notificationJobs.id, today.id));
      await expect(retryNotificationJob(owner.id, today.id, now)).rejects.toMatchObject({ code: "NOTIFICATION_SOURCE_UNAVAILABLE" });
    } finally { await getDb().delete(users).where(eq(users.id, owner.id)); }
  });
});
