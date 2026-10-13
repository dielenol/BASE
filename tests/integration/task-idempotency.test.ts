import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { taskCreationRequests, tasks, users } from "@/db/schema";
import { createTaskIdempotently, listTodayTaskOverview } from "@/modules/tasks/repository";
import { createTaskSchema } from "@/modules/tasks/schemas";

let ownerId: string;
let otherId: string;
beforeAll(async () => {
  const rows = await getDb().insert(users).values([
    { email: `task-receipt-owner-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" },
    { email: `task-receipt-other-${randomUUID()}@life-os.local`, timeZone: "Asia/Seoul" },
  ]).returning();
  [ownerId, otherId] = rows.map((row) => row.id);
});
afterAll(async () => { await getDb().delete(users).where(inArray(users.id, [ownerId, otherId])); await getPool().end(); });

describe("durable per-account task receipts", () => {
  it("serializes concurrent same-key replays into one task", async () => {
    const clientRequestId = randomUUID();
    const input = createTaskSchema.parse({ title: "응답이 사라진 작업", clientRequestId });
    const results = await Promise.all(Array.from({ length: 4 }, () => createTaskIdempotently(ownerId, input)));
    expect(new Set(results.map((task) => task.id)).size).toBe(1);
    expect(results).toEqual(Array.from({ length: 4 }, () => results[0]));
    const receipts = await getDb().select().from(taskCreationRequests).where(eq(taskCreationRequests.clientRequestId, clientRequestId));
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({ userId: ownerId, taskId: results[0].id, result: results[0] });
    const rows = await getDb().select().from(tasks).where(eq(tasks.title, input.title));
    expect(rows).toHaveLength(1);
  });
  it("rejects a changed payload and isolates identical keys between accounts", async () => {
    const clientRequestId = randomUUID();
    const input = createTaskSchema.parse({ title: "원래 제목", clientRequestId });
    const first = await createTaskIdempotently(ownerId, input);
    await expect(createTaskIdempotently(ownerId, { ...input, title: "다른 제목" })).rejects.toMatchObject({ status: 409, code: "TASK_REQUEST_CONFLICT" });
    const other = await createTaskIdempotently(otherId, input);
    expect(other.id).not.toBe(first.id);
  });
  it("replays the original result after rename, deletion and date rollover", async () => {
    const input = createTaskSchema.parse({ title: "처음 저장된 제목", plannedOn: "2026-10-13", clientRequestId: randomUUID() });
    const first = await createTaskIdempotently(ownerId, input, { minimumDate: "2026-10-13" });
    await getDb().update(tasks).set({ title: "새 제목" }).where(eq(tasks.id, first.id));
    expect(await createTaskIdempotently(ownerId, input, { minimumDate: "2026-10-14" })).toEqual(first);
    await getDb().delete(tasks).where(eq(tasks.id, first.id));
    expect(await createTaskIdempotently(ownerId, input)).toEqual(first);
    const [receipt] = await getDb().select().from(taskCreationRequests).where(eq(taskCreationRequests.clientRequestId, input.clientRequestId!));
    expect(receipt.taskId).toBeNull();
  });
  it("rolls back failed creation claims so corrected data can reuse the key", async () => {
    const clientRequestId = randomUUID();
    const input = createTaskSchema.parse({ title: "유효하지 않은 프로젝트", projectId: randomUUID(), clientRequestId });
    await expect(createTaskIdempotently(ownerId, input)).rejects.toMatchObject({ status: 400 });
    expect(await getDb().select().from(taskCreationRequests).where(eq(taskCreationRequests.clientRequestId, clientRequestId))).toEqual([]);
    await expect(createTaskIdempotently(ownerId, { ...input, projectId: undefined })).resolves.toMatchObject({ title: input.title });
  });
  it("includes all Today demand beyond the rendered one-hundred rows", async () => {
    const now = new Date("2026-10-13T03:00:00.000Z");
    await getDb().insert(tasks).values(Array.from({ length: 103 }, (_, index) => ({
      userId: otherId, title: `한도 밖 수요 ${index}`, status: "active" as const, plannedOn: "2026-10-13", durationMinutes: 10,
    })));
    const overview = await listTodayTaskOverview(otherId, "2026-10-13", "Asia/Seoul", now);
    expect(overview.todayTaskTotal).toBe(103);
    expect(overview.todayTasks).toHaveLength(100);
    expect(overview.hiddenDemand).toHaveLength(3);
    expect(overview.hiddenDemand.reduce((sum, task) => sum + (task.durationMinutes ?? 0), 0)).toBe(30);
  });
});
