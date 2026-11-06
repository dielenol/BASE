import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { tasks, users } from "@/db/schema";
import { paginateTaskBranches } from "@/modules/tasks/pagination";
import { clearRecurringTaskPreparationCache } from "@/modules/tasks/read-preparation";
import { listTaskPage, listTasks } from "@/modules/tasks/repository";

const now = new Date("2026-11-06T03:00:00Z");
let userId: string;

beforeEach(async () => {
  clearRecurringTaskPreparationCache();
  const [owner] = await getDb().insert(users).values({ email: `task-page-${randomUUID()}@life-os.test`, timeZone: "Asia/Seoul" }).returning();
  userId = owner.id;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await getDb().delete(users).where(eq(users.id, userId));
  clearRecurringTaskPreparationCache();
});
afterAll(async () => { await getPool().end(); });

it("loads full task content only for the selected page while preserving the complete branch order", async () => {
  await getDb().execute(sql`
    insert into tasks(user_id, title, status, notes, priority, created_at)
    select ${userId}::uuid, 'Task ' || lpad(n::text, 4, '0'), 'active', repeat('long task notes ', 400),
      n % 5, now() - n * interval '1 minute'
    from generate_series(1, 2000) n
  `);
  const input = { view: "all" as const, sort: "title" as const, page: 3, pageSize: 50, includeAllIds: true };
  const legacy = await capture(() => listTasks(userId, input, now));
  const expected = paginateTaskBranches(legacy.result, input.page, input.pageSize);
  const optimized = await capture(() => listTaskPage(userId, input, now));
  expect(optimized.result).toMatchObject(expected);
  expect(optimized.result.allTaskIds).toEqual(legacy.result.map((task) => task.id));
  expect(optimized.result.tasks.every((task) => task.notes === "long task notes ".repeat(400))).toBe(true);
  expect(optimized.bytes).toBeLessThan(legacy.bytes / 10);
  const contentQueries = optimized.queries.filter((query) => query.text.includes('"tasks"."notes"'));
  expect(contentQueries.map((query) => query.rows)).toEqual([101, 50]);
  console.info("task_page_performance", { fixtureTasks: 2000, fullListDatabaseBytes: legacy.bytes, pageDatabaseBytes: optimized.bytes, contentRows: contentQueries.map((query) => query.rows) });
});

it("keeps a small account on the original single full-content query without a transaction", async () => {
  await getDb().insert(tasks).values(Array.from({ length: 51 }, (_, index) => ({ userId, title: `A small task ${index}`, status: "active" as const })));
  const captured = await capture(() => listTaskPage(userId, { view: "all" }, now));
  expect(captured.result.tasks).toHaveLength(50);
  expect(captured.result.total).toBe(51);
  expect(captured.queries.filter((query) => query.text.includes('"tasks"."notes"'))).toHaveLength(1);
  expect(captured.queries.some((query) => /^(begin|set transaction|commit)/i.test(query.text))).toBe(false);
});

it("keeps filtered children, complete branches, page clamping and empty results equivalent to full-list pagination", async () => {
  const [parent, other] = await getDb().insert(tasks).values([
    { userId, title: "Z parent", status: "active" as const, notes: "parent note", priority: 1 },
    { userId, title: "C other", status: "waiting" as const, priority: 2 },
  ]).returning();
  const [child] = await getDb().insert(tasks).values({ userId, title: "A child", status: "active", parentTaskId: parent.id, priority: 3 }).returning();
  await getDb().insert(tasks).values([
    { userId, title: "B grandchild", status: "active", parentTaskId: child.id },
    { userId, title: "D completed", status: "done", completedAt: now },
    { userId, title: "E deleted", status: "active", deletedAt: now, parentTaskId: other.id },
  ]);
  // Keep the unfiltered hierarchy cases on the optimized snapshot path too.
  await getDb().insert(tasks).values(Array.from({ length: 150 }, (_, index) => ({ userId, title: `ZZ filler ${index}`, status: "active" as const })));
  for (const input of [
    { view: "all" as const, sort: "title" as const },
    { view: "all" as const, sort: "priority" as const },
    { view: "all" as const, query: "child" },
    { view: "all" as const, query: "parent note" },
    { view: "waiting" as const },
    { view: "completed" as const },
    { view: "trash" as const },
    { view: "all" as const, query: "no matching row" },
  ]) {
    const all = await listTasks(userId, input, now);
    for (const page of [1, 2, 99]) {
      const actual = await listTaskPage(userId, { ...input, page, pageSize: 1 }, now);
      expect(actual).toMatchObject(paginateTaskBranches(all, page, 1));
      expect(actual.allTaskIds).toBeUndefined();
      if (actual.tasks.some((task) => task.id === child.id)) expect(actual.hierarchyContext[child.id].parentTitle).toBe(parent.title);
    }
  }
});

async function capture<T>(run: () => Promise<T>) {
  const original = Client.prototype.query;
  const queries: Array<{ text: string; rows: number; bytes: number }> = [];
  // Pool queries use pg's callback form; transaction queries use promises.
  // Observe both, without changing either completion/error contract.
  const spy = vi.spyOn(Client.prototype, "query").mockImplementation(function (this: Client, ...args: unknown[]) {
    const query = args[0];
    const record = { text: typeof query === "string" ? query : query && typeof query === "object" && "text" in query ? String(query.text) : "", rows: 0, bytes: 0 };
    queries.push(record);
    function observe(value: unknown) {
      const rows = value && typeof value === "object" && "rows" in value && Array.isArray(value.rows) ? value.rows : [];
      record.rows = rows.length;
      record.bytes = Buffer.byteLength(JSON.stringify(rows));
    }
    const callback = args.at(-1);
    if (typeof callback === "function") {
      args[args.length - 1] = (error: unknown, value: unknown) => { observe(value); callback(error, value); };
    }
    const result = Reflect.apply(original, this, args);
    if (result && typeof result.then === "function") return result.then((value: unknown) => { observe(value); return value; });
    return result;
  } as typeof Client.prototype.query);
  try {
    const result = await run();
    return { result, queries, bytes: queries.reduce((sum, query) => sum + query.bytes, 0) };
  } finally { spy.mockRestore(); }
}
