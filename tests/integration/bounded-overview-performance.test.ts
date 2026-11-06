import { randomUUID } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { areas, goalProjects, goals, notificationJobs, projects, todayDigestSchedules, users } from "@/db/schema";
import { getGoal, listGoals } from "@/modules/goals/repository";
import { getNotificationOverview } from "@/modules/notifications/repository";

const now = new Date("2035-01-01T00:00:00.000Z");
const at = (seconds: number) => new Date(now.getTime() + seconds * 1_000);
let ownerId: string;
let strangerId: string;

beforeEach(async () => {
  ownerId = randomUUID();
  strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({ id, email: `overview-${id}@life-os.test` })));
});

afterEach(async () => {
  await getDb().delete(users).where(inArray(users.id, [ownerId, strangerId]));
});

afterAll(async () => {
  await getPool().end();
});

describe("bounded overview reads", () => {
  it("returns only the requested goal and its visible links as the owner's list grows", async () => {
    const db = getDb();
    const [area, foreignArea] = await db.insert(areas).values([
      { userId: ownerId, name: "Owner area" },
      { userId: strangerId, name: "Foreign area" },
    ]).returning();
    const [zulu, alpha, deletedProject, foreignProject] = await db.insert(projects).values([
      { userId: ownerId, name: "Zulu" },
      { userId: ownerId, name: "Alpha" },
      { userId: ownerId, name: "Deleted project", deletedAt: now },
      { userId: strangerId, name: "Foreign project" },
    ]).returning();
    const [target, unlinked, deleted] = await db.insert(goals).values([
      { id: `a${randomUUID().slice(1)}`, userId: ownerId, title: "Target goal", areaId: area.id, createdAt: now },
      { userId: ownerId, title: "Unlinked goal", areaId: foreignArea.id, createdAt: at(1) },
      { userId: ownerId, title: "Deleted goal", deletedAt: now },
    ]).returning();
    await db.insert(goalProjects).values([zulu, alpha, deletedProject, foreignProject].map((project) => ({
      goalId: target.id, projectId: project.id,
    })));
    const before = await captureRows(/from "(?:goals|goal_projects)"/, () => getGoal(ownerId, target.id));

    await db.execute(sql`
      with history as (
        insert into goals (user_id, title, created_at)
        select ${ownerId}::uuid, 'History goal ' || n, ${now}::timestamptz + (n + 1) * interval '1 second'
        from generate_series(1, 2500) as n
        returning id
      )
      insert into goal_projects (goal_id, project_id)
      select id, ${alpha.id}::uuid from history
    `);

    const detail = await captureRows(/from "(?:goals|goal_projects)"/, () => getGoal(ownerId, target.id));
    const list = await captureRows(/from "(?:goals|goal_projects)"/, () => listGoals(ownerId));
    expect(detail).toEqual(before);
    expect(detail.rowCount).toBe(3);
    expect(detail.result).toMatchObject({
      id: target.id,
      areaName: area.name,
      projects: [{ id: alpha.id, name: alpha.name }, { id: zulu.id, name: zulu.name }],
    });
    // Goal detail formerly used this full list read and searched the result in JS.
    expect(list.rowCount).toBe(5_004);
    expect(list.result).toHaveLength(2_502);
    expect(list.result[0]).toEqual(detail.result);
    expect(list.result[1]).toMatchObject({ id: unlinked.id, areaId: foreignArea.id, areaName: null, projects: [] });
    expect(list.result.at(-1)).toMatchObject({ title: "History goal 2500", projects: [{ id: alpha.id, name: alpha.name }] });
    expect(await getGoal(ownerId, unlinked.id)).toEqual(list.result[1]);
    for (const [userId, goalId] of [
      [strangerId, target.id],
      [ownerId, deleted.id],
      [ownerId, target.id.toUpperCase()],
      [ownerId, "not-a-uuid"],
    ]) {
      await expect(getGoal(userId, goalId)).rejects.toMatchObject({ status: 404, code: "GOAL_NOT_FOUND" });
    }
  });

  it("limits notification rows while preserving digest precedence, failure order and diagnostics", async () => {
    const db = getDb();
    const [active, canceledOnly, empty] = await db.insert(todayDigestSchedules).values([
      { userId: ownerId, localTime: "08:00" },
      { userId: ownerId, localTime: "12:00", enabled: false },
      { userId: ownerId, localTime: "18:00" },
    ]).returning();
    const removedScheduleId = randomUUID();
    const digest = (sourceId: string): Partial<typeof notificationJobs.$inferInsert> => ({
      kind: "today_digest", sourceType: "today_digest", sourceId,
    });
    const selected = job(ownerId, "selected", { ...digest(active.id), updatedAt: at(-10) });
    const selectedCanceled = job(ownerId, "canceled-only-selected", {
      ...digest(canceledOnly.id), status: "canceled", updatedAt: at(-100),
    });
    const latestFailures = [
      job(ownerId, "removed-schedule-dead", { ...digest(removedScheduleId), status: "dead", updatedAt: at(-1) }),
      job(ownerId, "completed-partial", { status: "partial", completedAt: at(-5), updatedAt: at(-2) }),
      ...[3, 4, 5].map((n) => job(ownerId, `dead-${n}`, { status: "dead", updatedAt: at(-n) })),
    ];
    await db.insert(notificationJobs).values([
      selected,
      job(ownerId, "older-scheduled", { ...digest(active.id), scheduledAt: at(-150), updatedAt: at(100) }),
      job(ownerId, "older-update", { ...digest(active.id), updatedAt: at(-20) }),
      job(ownerId, "canceled", { ...digest(active.id), status: "canceled", scheduledAt: at(500) }),
      job(ownerId, "other-kind", { kind: "task_due", sourceType: "task", sourceId: active.id, scheduledAt: at(500) }),
      job(strangerId, "foreign-digest", { ...digest(active.id), scheduledAt: at(500) }),
      job(strangerId, "foreign-failure", { status: "dead", updatedAt: at(1) }),
      selectedCanceled,
      job(ownerId, "canceled-only-older", {
        ...digest(canceledOnly.id), status: "canceled", scheduledAt: at(-150), updatedAt: at(100),
      }),
      job(ownerId, "past-due", { status: "pending" }),
      job(ownerId, "available-now", { status: "pending", availableAt: now }),
      job(ownerId, "scheduled-now", { status: "pending", scheduledAt: now }),
      job(ownerId, "expires-now", { status: "pending", expiresAt: now }),
      job(ownerId, "processing", { status: "processing", leaseToken: randomUUID(), leaseExpiresAt: at(200) }),
      job(ownerId, "incomplete-partial", { status: "partial", updatedAt: at(-300) }),
      job(ownerId, "older-failure", { status: "dead", updatedAt: at(-6) }),
      ...latestFailures,
    ]);
    const before = await captureRows(/"notification_jobs"/, () => getNotificationOverview(ownerId, now));

    await db.execute(sql`
      insert into notification_jobs
        (user_id, kind, source_type, source_id, schedule_key, status, scheduled_at, available_at, expires_at, updated_at)
      select ${ownerId}::uuid,
        (case when n <= 2500 then 'test' else 'today_digest' end)::notification_kind,
        case when n <= 2500 then 'test' else 'today_digest' end,
        case when n <= 2500 then null when n <= 4000 then ${active.id}::uuid else ${removedScheduleId}::uuid end,
        'history-' || n, (case when n <= 2500 then 'dead' else 'sent' end)::notification_job_status,
        ${at(-86400)}::timestamptz, ${at(-86400)}::timestamptz, ${at(-86340)}::timestamptz, ${at(-86400)}::timestamptz
      from generate_series(1, 5000) as n
    `);

    const overview = await captureRows(/"notification_jobs"/, () => getNotificationOverview(ownerId, now));
    // Previously the overview read the schedules and every job in separate queries.
    const baseline = await captureRows(/"(?:notification_jobs|today_digest_schedules)"/, () => Promise.all([
      db.select({ id: todayDigestSchedules.id }).from(todayDigestSchedules).where(eq(todayDigestSchedules.userId, ownerId)),
      db.select({ id: notificationJobs.id }).from(notificationJobs).where(eq(notificationJobs.userId, ownerId)),
    ]));
    expect(baseline.rowCount).toBe(5_022);
    expect(overview.rowCount).toBe(before.rowCount);
    expect(overview.rowCount).toBe(8); // Three schedules and five failures sharing the aggregate counts.
    expect(overview.result.preferences.todayDigest.schedules).toEqual([
      { id: active.id, localTime: "08:00", enabled: true, onlyIfUnacknowledged: false, latestJob: summary(selected) },
      { id: canceledOnly.id, localTime: "12:00", enabled: false, onlyIfUnacknowledged: false, latestJob: summary(selectedCanceled) },
      { id: empty.id, localTime: "18:00", enabled: true, onlyIfUnacknowledged: false, latestJob: null },
    ]);
    expect(overview.result.preferences).toEqual(before.result.preferences);
    expect(overview.result.diagnostics.jobs).toEqual({ pending: 4, overdue: 3, dead: 2_505, partial: 2 });
    expect(overview.result.diagnostics.recentFailures).toEqual(latestFailures.map((failure) => ({
      id: failure.id,
      kind: failure.kind,
      status: failure.status,
      scheduledAt: failure.scheduledAt,
      lastErrorCode: failure.lastErrorCode,
    })));
    expect(overview.result.diagnostics.recentFailures).toEqual(before.result.diagnostics.recentFailures);
  });

  it("returns zero diagnostics and no failure placeholder for an empty account", async () => {
    const overview = await getNotificationOverview(ownerId, now);
    expect(overview.diagnostics.jobs).toEqual({ pending: 0, overdue: 0, dead: 0, partial: 0 });
    expect(overview.diagnostics.recentFailures).toEqual([]);
  });

  it("keeps failure counts and items consistent when a worker completes a job during the overview read", async () => {
    const pending = job(ownerId, "concurrent-failure", { status: "pending" });
    await getDb().insert(notificationJobs).values(pending);
    const pool = getPool();
    const query = pool.query;
    let countsRead!: () => void;
    const afterCounts = new Promise<void>((resolve) => { countsRead = resolve; });
    const spy = vi.spyOn(pool, "query").mockImplementation(async function (...args: unknown[]) {
      const request = args[0];
      const text = typeof request === "string" ? request :
        request && typeof request === "object" && "text" in request ? String(request.text) : "";
      if (text.includes('"notification_jobs"') && text.includes("count(*) filter")) {
        const result = await Reflect.apply(query, pool, args);
        // A separate failure-list query would observe this newer committed state.
        await Reflect.apply(query, pool, ["update notification_jobs set status = 'dead' where id = $1", [pending.id]]);
        countsRead();
        return result;
      }
      if (text.includes('from "notification_jobs"') && text.includes(" limit ")) await afterCounts;
      return Reflect.apply(query, pool, args);
    } as typeof pool.query);
    try {
      const overview = await getNotificationOverview(ownerId, now);
      expect(overview.diagnostics.jobs).toMatchObject({ pending: 1, dead: 0 });
      expect(overview.diagnostics.recentFailures).toEqual([]);
    } finally {
      countsRead();
      spy.mockRestore();
    }
    const updated = await getNotificationOverview(ownerId, now);
    expect(updated.diagnostics.jobs).toMatchObject({ pending: 0, dead: 1 });
    expect(updated.diagnostics.recentFailures).toEqual([expect.objectContaining({ id: pending.id, status: "dead" })]);
  });
});

function job(userId: string, key: string, changes: Partial<typeof notificationJobs.$inferInsert> = {}) {
  return {
    id: randomUUID(), userId, scheduleKey: key,
    kind: "test" as const, sourceType: "test", status: "sent" as const,
    scheduledAt: at(-100), availableAt: at(-100), expiresAt: at(600),
    updatedAt: at(-50), completedAt: null, lastErrorCode: `code-${key}`,
    ...changes,
  };
}

function summary({ id, status, scheduledAt, completedAt, lastErrorCode }: ReturnType<typeof job>) {
  return { id, status, scheduledAt, completedAt, lastErrorCode };
}

async function captureRows<T>(tablePattern: RegExp, run: () => PromiseLike<T>) {
  const spy = vi.spyOn(getPool(), "query");
  try {
    const result = await run();
    const calls: readonly (readonly unknown[])[] = spy.mock.calls;
    const relevantQueries = spy.mock.results.filter((_, index) => {
      const [query] = calls[index];
      const queryText = typeof query === "string" ? query :
        query && typeof query === "object" && "text" in query ? String(query.text) : "";
      return tablePattern.test(queryText);
    });
    const queryResults: unknown[] = await Promise.all(relevantQueries.map((call) => call.type === "return" ? call.value : undefined));
    const rowCount = queryResults.reduce<number>((sum, value) => sum + (
      value && typeof value === "object" && "rows" in value && Array.isArray(value.rows) ? value.rows.length : 0
    ), 0);
    return { result, rowCount };
  } finally {
    spy.mockRestore();
  }
}
