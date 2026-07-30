import { randomUUID } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { tasks, users } from "@/db/schema";
import { getDateKey } from "@/modules/tasks/domain";
import { ensureUser, getUserBySessionIdentity } from "@/modules/auth/repository";
import { getReviewTaskCounts } from "@/modules/tasks/repository";

const createdUserIds = new Set<string>();

afterAll(async () => {
  if (createdUserIds.size > 0) {
    await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
  }
  await getPool().end();
});

describe("authentication and review query performance paths", () => {
  it("atomically returns one user for simultaneous case-insensitive upserts", async () => {
    const localPart = `Concurrent-${randomUUID()}`;
    const profiles = Array.from({ length: 8 }, (_, index) => ensureUser({
      email: index % 2 === 0
        ? `${localPart}@life-os.local`
        : `${localPart.toUpperCase()}@LIFE-OS.LOCAL`,
      displayName: "동시 로그인 사용자",
    }));

    const results = await Promise.all(profiles);
    results.forEach((user) => createdUserIds.add(user.id));
    expect(new Set(results.map((user) => user.id))).toEqual(new Set([results[0].id]));

    const storedUsers = await getDb()
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(sql`lower(${users.email}) = ${`${localPart}@life-os.local`.toLowerCase()}`);
    expect(storedUsers).toEqual([{
      id: results[0].id,
      email: `${localPart}@life-os.local`.toLowerCase(),
    }]);
  });

  it("loads a signed-in user without touching login metadata", async () => {
    const email = `session-lookup-${randomUUID()}@life-os.local`;
    const created = await ensureUser({ email, displayName: "로그인 사용자" });
    createdUserIds.add(created.id);
    const loginAt = new Date("2025-01-02T03:04:05.000Z");

    await getDb()
      .update(users)
      .set({ lastSeenAt: loginAt, updatedAt: loginAt })
      .where(eq(users.id, created.id));

    await expect(getUserBySessionIdentity({
      id: created.id,
      email: "different-session-email@life-os.local",
    })).resolves.toMatchObject({
      id: created.id,
      email,
      lastSeenAt: loginAt,
      updatedAt: loginAt,
    });

    await expect(getUserBySessionIdentity({
      id: "legacy-google-subject",
      email: email.toUpperCase(),
    })).resolves.toMatchObject({ id: created.id, email });

    const [stored] = await getDb().select().from(users).where(eq(users.id, created.id));
    expect(stored.lastSeenAt).toEqual(loginAt);
    expect(stored.updatedAt).toEqual(loginAt);
  });

  it("counts all weekly-review buckets with one conditional aggregate", async () => {
    const [owner] = await getDb()
      .insert(users)
      .values({ email: `review-counts-${randomUUID()}@life-os.local` })
      .returning();
    createdUserIds.add(owner.id);
    const today = getDateKey();

    await getDb().insert(tasks).values([
      { userId: owner.id, title: "인박스", status: "inbox" },
      { userId: owner.id, title: "오늘", status: "active", plannedOn: today },
      { userId: owner.id, title: "날짜 없는 진행 작업", status: "active" },
      { userId: owner.id, title: "대기이자 오늘", status: "waiting", dueOn: today },
      { userId: owner.id, title: "언젠가이자 오늘", status: "someday", plannedOn: today },
      { userId: owner.id, title: "완료", status: "done", dueOn: today, completedAt: new Date() },
      { userId: owner.id, title: "삭제", status: "active", plannedOn: today, deletedAt: new Date() },
    ]);

    await expect(getReviewTaskCounts(owner.id)).resolves.toEqual({
      inbox: 1,
      today: 4,
      waiting: 1,
      someday: 1,
    });

    const [deletedCount] = await getDb()
      .select({ count: sql<number>`count(*)::int` })
      .from(tasks)
      .where(and(eq(tasks.userId, owner.id), eq(tasks.title, "삭제")));
    expect(deletedCount.count).toBe(1);
  });
});
