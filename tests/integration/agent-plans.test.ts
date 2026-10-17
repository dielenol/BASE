import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentProposals, agentRuns, calendarMutationQueue, externalCalendars, externalEvents, googleConnections, planningApplications, tasks, taskSeries, timeBlocks, users } from "@/db/schema";
import { approveAgentPlan, createAgentPlan, listAgentPlans, rejectAgentPlan } from "@/modules/agent-plans/repository";
import { applyPlanning, previewPlanningReadOnly } from "@/modules/planning/repository";
import { planningFingerprint } from "@/modules/planning/token";

const now = new Date("2026-10-16T00:00:00Z");
const ids: string[] = [];
afterEach(async () => { if (ids.length) await getDb().delete(users).where(inArray(users.id, ids.splice(0))); });
afterAll(async () => { await getPool().end(); });
async function fixture() {
  const [user] = await getDb().insert(users).values({ email: `agent-plan-${randomUUID()}@life-os.local`, dayStartTime: "09:00", dayEndTime: "18:00" }).returning();
  ids.push(user.id);
  await getDb().insert(googleConnections).values({ userId: user.id, accessTokenEncrypted: "deterministic-invalid-token-no-http", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  const [calendar] = await getDb().insert(externalCalendars).values({ userId: user.id, googleCalendarId: randomUUID(), name: "계획", kind: "life_os", accessRole: "owner", isSelected: true, syncState: "synced", lastSyncedAt: now }).returning();
  const taskRows = await getDb().insert(tasks).values([1, 2, 3].map((position) => ({ userId: user.id, title: `작업 ${position}`, status: "active" as const, dueOn: "2026-10-16", durationMinutes: 30, position }))).returning();
  const [run] = await getDb().insert(agentRuns).values({ userId: user.id, requestId: randomUUID(), status: "succeeded", context: {}, result: { summary: "추천", recommendations: taskRows.slice(0, 2).map(({ id }) => ({ taskId: id, reason: "마감" })), safetyWarnings: [] }, expiresAt: new Date(now.getTime() + 600_000), finishedAt: now }).returning();
  return { user, calendar, taskRows, run };
}

describe("agent planning approval and durable planner receipt", () => {
  it("captures the current planned date with the placement snapshot and keeps it immutable", async () => {
    const { user, run, taskRows } = await fixture();
    // The run existed before the user changed their saved plan.
    await getDb().update(tasks).set({ plannedOn: "2026-10-15" }).where(eq(tasks.id, taskRows[0].id));
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    const proposed = plan.preview.proposals.find((item) => item.taskId === taskRows[0].id)!;
    expect(proposed.beforePlannedOn).toBe("2026-10-15");
    expect(proposed.day).toBe("2026-10-16");
    expect(plan.preview.proposals.find((item) => item.taskId === taskRows[1].id)!.beforePlannedOn).toBeNull();
    await getDb().update(tasks).set({ plannedOn: "2026-10-16" }).where(eq(tasks.id, taskRows[0].id));
    const stored = (await listAgentPlans(user.id, run.id))[0];
    expect(stored.preview.proposals.find((item) => item.taskId === taskRows[0].id)!.beforePlannedOn).toBe("2026-10-15");
    expect(stored.payloadHash).toBe(plan.payloadHash);
  });
  it("projects live Calendar pending, success, failure and missing state separately from local application", async () => {
    const { user, run, taskRows } = await fixture();
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    expect(plan.syncStatus).toBeNull();
    const applied = await approveAgentPlan(user.id, plan.id, { taskIds: [taskRows[0].id], expectedHash: plan.payloadHash }, now);
    expect(applied.proposal.syncStatus).toBe("pending");
    const blockId = applied.application.timeBlockIds[0];
    const [block] = await getDb().select().from(timeBlocks).where(eq(timeBlocks.id, blockId));
    await getDb().update(timeBlocks).set({ syncState: "synced" }).where(eq(timeBlocks.id, blockId));
    await getDb().update(externalEvents).set({ syncState: "synced" }).where(eq(externalEvents.id, block.externalEventId!));
    await getDb().update(calendarMutationQueue).set({ status: "succeeded" }).where(eq(calendarMutationQueue.externalEventId, block.externalEventId!));
    expect((await listAgentPlans(user.id, run.id))[0].syncStatus).toBe("synced");
    // Queue failure alone must not be presented as Calendar success.
    await getDb().update(calendarMutationQueue).set({ status: "failed" }).where(eq(calendarMutationQueue.externalEventId, block.externalEventId!));
    const failed = (await listAgentPlans(user.id, run.id))[0];
    expect(failed.syncStatus).toBe("failed");
    expect(failed.applicationResult?.timeBlockIds).toEqual([blockId]);
    await getDb().delete(timeBlocks).where(eq(timeBlocks.id, blockId));
    expect((await listAgentPlans(user.id, run.id))[0].syncStatus).toBe("unknown");
  });
  it("displays only recommended tasks without exposing planner authorization", async () => {
    const { user, run, taskRows } = await fixture();
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    expect(plan.preview.proposals.map((item) => item.taskId).sort()).toEqual(taskRows.slice(0, 2).map((item) => item.id).sort());
    expect(JSON.stringify(plan)).not.toContain("token");
    expect((await listAgentPlans(user.id, run.id))[0]).toEqual(plan);
    await expect(createAgentPlan(randomUUID(), run.id, { mode: "current" }, now)).rejects.toMatchObject({ status: 404 });
    await expect(listAgentPlans(randomUUID(), run.id)).rejects.toMatchObject({ status: 404 });
    await expect(approveAgentPlan(randomUUID(), plan.id, { taskIds: [taskRows[0].id], expectedHash: plan.payloadHash }, now)).rejects.toMatchObject({ status: 404 });
    await expect(rejectAgentPlan(randomUUID(), plan.id, now)).rejects.toMatchObject({ status: 404 });
  });
  it("applies the whole selection once under duplicate concurrent approval and locks that selection", async () => {
    const { user, run, taskRows } = await fixture();
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    const input = { taskIds: taskRows.slice(0, 2).map((item) => item.id), expectedHash: plan.payloadHash };
    const [first, second] = await Promise.all([approveAgentPlan(user.id, plan.id, input, now), approveAgentPlan(user.id, plan.id, { ...input, taskIds: [...input.taskIds].reverse() }, now)]);
    expect(first.application.timeBlockIds).toEqual(second.application.timeBlockIds);
    expect(first.proposal.status).toBe("applied");
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, user.id))).toHaveLength(2);
    expect(await getDb().select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, user.id))).toHaveLength(2);
    expect(await getDb().select().from(planningApplications).where(eq(planningApplications.userId, user.id))).toHaveLength(1);
    await expect(approveAgentPlan(user.id, plan.id, { ...input, taskIds: [input.taskIds[0]] }, now)).rejects.toMatchObject({ code: "AGENT_PLAN_SELECTION_LOCKED" });
    await expect(rejectAgentPlan(user.id, plan.id, now)).rejects.toMatchObject({ code: "AGENT_PLAN_ALREADY_APPROVED" });
  });
  it("recovers the planner receipt after a lost response even beyond proposal expiry", async () => {
    const { user, run } = await fixture();
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    const taskIds = plan.preview.proposals.map((item) => item.taskId).sort();
    const requestId = randomUUID();
    // Simulate the crash boundary after planner commit but before proposal update.
    const [stored] = await getDb().update(agentProposals).set({ status: "approved", selectedTaskIds: taskIds, selectionHash: planningFingerprint(taskIds), executionRequestId: requestId, approvedAt: now }).where(eq(agentProposals.id, plan.id)).returning();
    const application = await applyPlanning(user.id, { token: stored.plannerToken, taskIds, requestId }, now);
    const recovered = await approveAgentPlan(user.id, plan.id, { taskIds, expectedHash: plan.payloadHash }, new Date(now.getTime() + 3_600_000));
    expect(recovered.application.timeBlockIds).toEqual(application.timeBlockIds);
    expect(recovered.application.replayed).toBe(true);
    expect(recovered.proposal.status).toBe("applied");
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, user.id))).toHaveLength(taskIds.length);
  });
  it("rejects expired initial approvals, changed hashes and foreign selections without writes", async () => {
    const { user, run, taskRows } = await fixture();
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    const input = { taskIds: [taskRows[0].id], expectedHash: plan.payloadHash };
    await expect(approveAgentPlan(user.id, plan.id, { ...input, expectedHash: "0".repeat(64) }, now)).rejects.toMatchObject({ code: "AGENT_PLAN_CHANGED" });
    await expect(approveAgentPlan(user.id, plan.id, { ...input, taskIds: [taskRows[2].id] }, now)).rejects.toMatchObject({ code: "INVALID_AGENT_PLAN_SELECTION" });
    await expect(approveAgentPlan(user.id, plan.id, input, new Date(plan.expiresAt))).rejects.toMatchObject({ code: "AGENT_PLAN_EXPIRED" });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, user.id))).toHaveLength(0);
    expect((await listAgentPlans(user.id, run.id))[0].status).toBe("pending");
    expect((await rejectAgentPlan(user.id, plan.id, now)).status).toBe("rejected");
    await expect(approveAgentPlan(user.id, plan.id, input, now)).rejects.toMatchObject({ code: "AGENT_PLAN_REJECTED" });
  });
  it("reuses the existing planner conflict check after approval without partial changes", async () => {
    const { user, run, calendar } = await fixture();
    const plan = await createAgentPlan(user.id, run.id, { mode: "current" }, now);
    const proposal = plan.preview.proposals[0];
    await getDb().insert(externalEvents).values({ userId: user.id, externalCalendarId: calendar.id, googleEventId: randomUUID(), title: "승인 직전 일정", startsAt: new Date(proposal.startsAt), endsAt: new Date(proposal.endsAt) });
    await expect(approveAgentPlan(user.id, plan.id, { taskIds: [proposal.taskId], expectedHash: plan.payloadHash }, now)).rejects.toMatchObject({ code: "PLANNING_PREVIEW_STALE" });
    expect(await getDb().select().from(timeBlocks).where(eq(timeBlocks.userId, user.id))).toHaveLength(0);
    expect(await getDb().select().from(planningApplications).where(eq(planningApplications.userId, user.id))).toHaveLength(0);
  });
  it("keeps read-only planning free of recurrence preparation writes", async () => {
    const { user } = await fixture();
    const [series] = await getDb().insert(taskSeries).values({ userId: user.id, title: "미준비 반복", rrule: "FREQ=DAILY", timeZone: "Asia/Seoul", startsAt: now, nextOccurrenceAt: now, taskTemplate: { title: "미준비 반복" } }).returning();
    const before = await getDb().select().from(tasks).where(eq(tasks.userId, user.id));
    await previewPlanningReadOnly(user.id, "current", now);
    expect(await getDb().select().from(tasks).where(eq(tasks.userId, user.id))).toEqual(before);
    expect(await getDb().select().from(tasks).where(and(eq(tasks.userId, user.id), eq(tasks.seriesId, series.id)))).toHaveLength(0);
    expect((await getDb().select().from(taskSeries).where(eq(taskSeries.id, series.id)))[0].nextOccurrenceAt).toEqual(now);
  });
  it("explains when none of the recommended tasks can be placed", async () => {
    const { user, run, taskRows } = await fixture();
    await getDb().update(tasks).set({ durationMinutes: null }).where(inArray(tasks.id, taskRows.slice(0, 2).map((item) => item.id)));
    await expect(createAgentPlan(user.id, run.id, { mode: "current" }, now)).rejects.toMatchObject({ code: "AGENT_PLAN_UNAVAILABLE", status: 409 });
  });
});
