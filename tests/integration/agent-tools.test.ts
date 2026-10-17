import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { calendarMutationQueue, externalCalendars, externalEvents, goals, googleConnections, tasks, taskSeries, timeBlocks, users } from "@/db/schema";
import { startOfZonedDay } from "@/lib/time-zone";
import { getDateKey } from "@/modules/tasks/domain";
import { callAgentTool, getTodayContext } from "@/modules/agent-tools/service";

const ownedIds: string[] = [];
afterAll(async () => {
  if (ownedIds.length) await getDb().delete(users).where(inArray(users.id, ownedIds));
  await getPool().end();
});
async function fixture() {
  const now = new Date();
  const [user] = await getDb().insert(users).values({ email: `agent-tools-${randomUUID()}@life-os.local` }).returning();
  ownedIds.push(user.id);
  const date = getDateKey(now, user.timeZone);
  const [calendar] = await getDb().insert(externalCalendars).values({
    userId: user.id, googleCalendarId: randomUUID(), name: "Agent test", kind: "life_os", accessRole: "owner", syncState: "synced", lastSyncedAt: now,
  }).returning();
  await getDb().insert(googleConnections).values({ userId: user.id, accessTokenEncrypted: "deterministic-invalid-token-no-http", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "Agent common task", status: "active", dueOn: date, durationMinutes: 30, notes: "Never expose task notes" }).returning();
  const [goal] = await getDb().insert(goals).values({ userId: user.id, title: "Agent common goal", description: "Never expose goal body" }).returning();
  const [event] = await getDb().insert(externalEvents).values({ userId: user.id, externalCalendarId: calendar.id, googleEventId: randomUUID(), title: "Agent common event",
    startsAt: startOfZonedDay(date, user.timeZone), endsAt: new Date(startOfZonedDay(date, user.timeZone).getTime() + 86_400_000), description: "Never expose event body", attendees: [{ email: "private@example.test", displayName: "Private", self: false, organizer: false, responseStatus: null }],
  }).returning();
  return { user, task, goal, event, calendar, now, date };
}
async function domainState(userId: string) {
  const db = getDb();
  return {
    tasks: await db.select().from(tasks).where(eq(tasks.userId, userId)),
    series: await db.select().from(taskSeries).where(eq(taskSeries.userId, userId)),
    blocks: await db.select().from(timeBlocks).where(eq(timeBlocks.userId, userId)),
    mutations: await db.select().from(calendarMutationQueue).where(eq(calendarMutationQueue.userId, userId)),
    calendars: await db.select().from(externalCalendars).where(eq(externalCalendars.userId, userId)),
  };
}
describe("read-only agent tools", () => {
  it("isolates minimal task/goal/calendar projections and validates recommendation ownership", async () => {
    const owner = await fixture();
    const other = await fixture();
    const context = await getTodayContext(owner.user.id, owner.now);
    expect(context.freshness.complete).toBe(true);
    expect(context.tasks.map(({ id }) => id)).toEqual([owner.task.id]);
    expect(context.goals.map(({ id }) => id)).toEqual([owner.goal.id]);
    expect(context.events.map(({ id }) => id)).toEqual([owner.event.id]);
    expect(context.tasks[0].url).toBe(`/tasks?taskId=${owner.task.id}`);
    expect(context.asOf).toBe(owner.now.toISOString());
    expect(context.date).toBe(owner.date);
    expect(context.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect((await getTodayContext(owner.user.id, owner.now)).fingerprint).toBe(context.fingerprint);
    expect(JSON.stringify(context)).not.toMatch(/Never expose|private@example|accessToken|googleEventId/);
    expect(await callAgentTool({ userId: owner.user.id }, "list_tasks", {})).toMatchObject({ tasks: [{ id: owner.task.id }] });
    expect(await callAgentTool({ userId: owner.user.id }, "list_goals", {})).toMatchObject({ goals: [{ id: owner.goal.id }] });
    const search = await callAgentTool({ userId: owner.user.id }, "search_workspace", { query: "Agent common" }) as { results: Array<{ id: string; kind: string }> };
    expect(search.results.map(({ id }) => id).sort()).toEqual([owner.task.id, owner.goal.id].sort());
    expect(search.results.map(({ kind }) => kind).sort()).toEqual(["goal", "task"]);
    await expect(callAgentTool({ userId: owner.user.id }, "propose_plan", { recommendations: [{ taskId: other.task.id, reason: "Cross-owner" }] })).rejects.toMatchObject({ code: "INVALID_AGENT_PLAN_EVIDENCE" });
    expect(await callAgentTool({ userId: owner.user.id }, "propose_plan", { recommendations: [{ taskId: owner.task.id, reason: "오늘 마감" }] })).toMatchObject({ recommendations: [{ task: { id: owner.task.id }, reason: "오늘 마감" }], deferred: false });
  });

  it("leaves unprepared recurrence and all domain state untouched across every tool", async () => {
    const owner = await fixture();
    await getDb().insert(taskSeries).values({ userId: owner.user.id, title: "Missing saved occurrence", rrule: "FREQ=DAILY", startsAt: startOfZonedDay(owner.date, "Asia/Seoul"), nextOccurrenceAt: owner.now });
    const before = await domainState(owner.user.id);
    const context = await callAgentTool({ userId: owner.user.id }, "get_today_context", {}) as Awaited<ReturnType<typeof getTodayContext>>;
    expect(context.freshness.complete).toBe(false);
    expect(context.freshness.warnings.join(" ")).toContain("반복");
    await callAgentTool({ userId: owner.user.id }, "list_tasks", {});
    await callAgentTool({ userId: owner.user.id }, "list_goals", {});
    await callAgentTool({ userId: owner.user.id }, "search_workspace", { query: "Agent" });
    expect(await callAgentTool({ userId: owner.user.id }, "propose_plan", { recommendations: [{ taskId: owner.task.id, reason: "근거" }] })).toMatchObject({ recommendations: [], deferred: true });
    expect(await domainState(owner.user.id)).toEqual(before);
  });

  it("bounds response items and text and reports incomplete or stale snapshots", async () => {
    const owner = await fixture();
    await getDb().insert(tasks).values(Array.from({ length: 55 }, (_, index) => ({ userId: owner.user.id, title: `${index} ${"가".repeat(2000)}`, status: "active" as const })));
    const context = await getTodayContext(owner.user.id, owner.now);
    expect(context.tasks).toHaveLength(30);
    expect(context.freshness.complete).toBe(false);
    expect(context.tasks.every(({ title }) => title.length <= 160)).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(context))).toBeLessThanOrEqual(65536);
    const page = await callAgentTool({ userId: owner.user.id }, "list_tasks", { limit: 2 }) as { tasks: unknown[]; nextOffset: number };
    expect(page.tasks).toHaveLength(2);
    expect(page.nextOffset).toBe(2);
    const search = await callAgentTool({ userId: owner.user.id }, "search_workspace", { query: "가", limit: 2 }) as { results: unknown[]; truncated: boolean };
    expect(search.results).toHaveLength(2);
    expect(search.truncated).toBe(true);
    await getDb().update(externalCalendars).set({ lastSyncedAt: new Date(owner.now.getTime() - 31 * 60_000) }).where(eq(externalCalendars.id, owner.calendar.id));
    const stale = await getTodayContext(owner.user.id, owner.now);
    expect(stale.freshness.warnings.join(" ")).toContain("동기화");
  });

  it("rejects caller-supplied identity, unbounded inputs and disallowed tools", async () => {
    const owner = await fixture();
    const context = { userId: owner.user.id };
    for (const [name, args] of [
      ["get_today_context", { userId: randomUUID() }],
      ["list_tasks", { limit: 51 }],
      ["list_tasks", { from: "2026-01-01", to: "2026-12-31" }],
      ["list_tasks", { from: "2026-02-30", to: "2026-03-01" }],
      ["list_goals", { userId: owner.user.id }],
      ["search_workspace", { query: "body", domains: ["ledger"] }],
      ["propose_plan", { recommendations: [{ taskId: owner.task.id, reason: "ok" }], approved: true }],
    ] as const) {
      await expect(callAgentTool(context, name, args)).rejects.toMatchObject({ code: "INVALID_AGENT_TOOL_ARGUMENTS" });
    }
    await expect(callAgentTool({ ...context, allowedTools: [] }, "list_tasks", {})).rejects.toMatchObject({ status: 403 });
    await expect(callAgentTool(context, "delete_task", {})).rejects.toMatchObject({ code: "AGENT_TOOL_NOT_FOUND" });
    await expect(getTodayContext(randomUUID())).rejects.toMatchObject({ code: "USER_NOT_FOUND" });
  });
});
