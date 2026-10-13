import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { calendarMutationQueue, externalCalendars, externalEvents, googleConnections, planningApplications, projects, tasks, timeBlocks, users } from "@/db/schema";
import { applyPlanning, previewPlanning } from "@/modules/planning/repository";
const now = new Date("2026-10-12T00:00:00Z");
const ownedIds: string[] = [];
afterAll(async () => { if (ownedIds.length) await getDb().delete(users).where(inArray(users.id, ownedIds)); await getPool().end(); });
async function fixture() {
  const [user] = await getDb().insert(users).values({ email: `planning-${randomUUID()}@life-os.local`, dayStartTime: "09:00", dayEndTime: "12:00" }).returning(); ownedIds.push(user.id);
  await getDb().insert(googleConnections).values({ userId: user.id, accessTokenEncrypted: "deterministic-invalid-token-no-http", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  const [calendar] = await getDb().insert(externalCalendars).values({ userId: user.id, googleCalendarId: randomUUID(), name: "Life OS", kind: "life_os", accessRole: "owner", isSelected: true, syncState: "synced" }).returning();
  const taskRows = await getDb().insert(tasks).values([{ userId: user.id, title: "마감 작업", status: "active", dueOn: "2026-10-12", durationMinutes: 60 }, { userId: user.id, title: "다음 작업", status: "active", durationMinutes: 60 }]).returning();
  return { user, calendar, taskRows };
}
describe("atomic weekly planning", () => {
  it("stores blocks, calendar intents and planned dates together and durably replays duplicate applies", async () => {
    const { user, calendar, taskRows } = await fixture();
    const preview = await previewPlanning(user.id, "current", now);
    expect(preview.proposals).toHaveLength(2);
    await getDb().update(externalCalendars).set({ operationLeaseToken: randomUUID(), operationLeaseUntil: new Date(now.getTime() + 60_000), lastSyncedAt: now, syncToken: "new-sync-token", updatedAt: now }).where(eq(externalCalendars.id, calendar.id));
    const input = { token: preview.token, taskIds: preview.proposals.map((proposal) => proposal.taskId), requestId: randomUUID() };
    const [applied, replay] = await Promise.all([applyPlanning(user.id, input, now), applyPlanning(user.id, input, now)]);
    expect(applied.timeBlockIds).toEqual(replay.timeBlockIds);
    expect([applied.replayed, replay.replayed].sort()).toEqual([false, true]);
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, user.id))).toHaveLength(2);
    expect(await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, user.id))).toHaveLength(2);
    expect(await getDb().select().from(planningApplications).where(eq(planningApplications.userId, user.id))).toHaveLength(1);
    expect((await getDb().select().from(tasks).where(inArray(tasks.id, taskRows.map((task) => task.id)))).every((task) => task.plannedOn === "2026-10-12")).toBe(true);
    expect((await applyPlanning(user.id, input, new Date("2026-10-13T00:00:00Z"))).replayed).toBe(true);
    await expect(applyPlanning(user.id, { ...input, taskIds: input.taskIds.slice(0, 1) }, now)).rejects.toMatchObject({ code: "PLANNING_REQUEST_REUSED" });
  });
  it("rejects stale task edits, new conflicts, settings and strangers without partial writes", async () => {
    const { user, calendar, taskRows } = await fixture();
    const first = await previewPlanning(user.id, "current", now);
    await getDb().update(tasks).set({ durationMinutes: 30, updatedAt: new Date(now.getTime() + 1) }).where(eq(tasks.id, taskRows[0].id));
    await expect(applyPlanning(user.id, { token: first.token, taskIds: [taskRows[0].id], requestId: randomUUID() }, now)).rejects.toMatchObject({ code: "PLANNING_PREVIEW_STALE" });
    const second = await previewPlanning(user.id, "current", now);
    const proposal = second.proposals[0];
    await getDb().insert(externalEvents).values({ userId: user.id, externalCalendarId: calendar.id, googleEventId: randomUUID(), title: "새 충돌", startsAt: new Date(proposal.startsAt), endsAt: new Date(proposal.endsAt) });
    await expect(applyPlanning(user.id, { token: second.token, taskIds: [proposal.taskId], requestId: randomUUID() }, now)).rejects.toMatchObject({ code: "PLANNING_PREVIEW_STALE" });
    const third = await previewPlanning(user.id, "current", now);
    await getDb().update(users).set({ dayEndTime: "11:00", updatedAt: new Date(now.getTime() + 1) }).where(eq(users.id, user.id));
    await expect(applyPlanning(user.id, { token: third.token, taskIds: [third.proposals[0].taskId], requestId: randomUUID() }, now)).rejects.toMatchObject({ code: "PLANNING_PREVIEW_STALE" });
    await expect(applyPlanning(randomUUID(), { token: third.token, taskIds: [third.proposals[0].taskId], requestId: randomUUID() }, now)).rejects.toMatchObject({ code: "INVALID_PLANNING_PREVIEW" });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, user.id))).toHaveLength(0);
    expect(await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, user.id))).toHaveLength(0);
  });
  it("excludes inherited completed projects and already scheduled task branches", async () => {
    const { user, calendar, taskRows } = await fixture();
    const [project] = await getDb().insert(projects).values({ userId: user.id, name: "완료한 결과", status: "completed", completedAt: now }).returning();
    await getDb().update(tasks).set({ projectId: project.id }).where(eq(tasks.id, taskRows[0].id));
    const [child] = await getDb().insert(tasks).values({ userId: user.id, title: "하위 작업", status: "active", parentTaskId: taskRows[1].id, durationMinutes: 30 }).returning();
    await getDb().insert(timeBlocks).values({ userId: user.id, taskId: child.id, externalCalendarId: calendar.id, startsAt: new Date("2026-10-13T00:00:00Z"), endsAt: new Date("2026-10-13T00:30:00Z") });
    const preview = await previewPlanning(user.id, "current", now);
    expect(preview.proposals).toHaveLength(0);
    expect(preview.skipped).toEqual(expect.arrayContaining([expect.objectContaining({ taskId: taskRows[1].id, reason: "hierarchy_overlap" }), expect.objectContaining({ taskId: child.id, reason: "already_scheduled" })]));
  });
});
