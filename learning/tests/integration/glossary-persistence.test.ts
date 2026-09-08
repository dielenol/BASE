// @vitest-environment node

import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb } from "@learning/lib/db/client";
import { getPool } from "@/db/client";
import { users as lifeUsers } from "@/db/schema";
import { recordGlossaryRecall } from "@learning/lib/db/glossary-mutations";
import { ensureUser } from "@learning/lib/db/queries";
import { glossaryReviews, users } from "@learning/lib/db/schema";
import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

const databaseConfigured = Boolean(process.env.DATABASE_URL);
if (databaseConfigured) {
  process.env.DATABASE_URL = requireLocalTestDatabaseUrl(process.env.DATABASE_URL!);
}
const ownerIds = [crypto.randomUUID(), crypto.randomUUID()];
const dayMs = 24 * 60 * 60 * 1000;

describe.skipIf(!databaseConfigured)("glossary review persistence", () => {
  beforeAll(async () => {
    await getDb()
      .insert(lifeUsers)
      .values(ownerIds.map((id) => ({ id, email: `learning-${id}@life-os.test` })));
    await getDb().delete(users).where(inArray(users.id, ownerIds));
    for (const id of ownerIds) await ensureUser(id);
  });
  afterAll(async () => {
    try {
      await getDb().delete(lifeUsers).where(inArray(lifeUsers.id, ownerIds));
    } finally {
      await getPool().end();
    }
  });

  it.each([false, true])(
    "preserves both concurrent recalls (existing row: %s)",
    async (existing) => {
      const input = {
        userId: ownerIds[0]!,
        termId: `term-${existing}`,
        result: "recalled" as const,
      };
      if (existing) await recordGlossaryRecall({ ...input, result: "again" });
      const startedAt = Date.now();
      const results = await Promise.all([recordGlossaryRecall(input), recordGlossaryRecall(input)]);
      expect(results.map((row) => row.reviewStage).sort()).toEqual([1, 2]);
      const [saved] = await getDb()
        .select()
        .from(glossaryReviews)
        .where(eq(glossaryReviews.termId, input.termId));
      expect(saved).toMatchObject({
        reviewStage: 2,
        recalledCount: 2,
        attemptCount: existing ? 3 : 2,
      });
      expect(saved!.reviewDueAt.getTime()).toBeGreaterThanOrEqual(startedAt + 7 * dayMs);
      expect(saved!.reviewDueAt.getTime()).toBeLessThanOrEqual(Date.now() + 7 * dayMs);
    },
  );

  it("resets an unsuccessful recall without changing another owner's progress", async () => {
    const termId = "shared-term";
    const first = { userId: ownerIds[0]!, termId, result: "recalled" as const };
    const second = {
      userId: ownerIds[1]!,
      termId,
      result: "recalled" as const,
    };
    await Promise.all([recordGlossaryRecall(first), recordGlossaryRecall(second)]);
    const startedAt = Date.now();
    const reset = await recordGlossaryRecall({ ...first, result: "again" });
    expect(reset).toMatchObject({
      reviewStage: 0,
      lastResult: "again",
      attemptCount: 2,
      recalledCount: 1,
    });
    expect(reset.reviewDueAt.getTime()).toBeGreaterThanOrEqual(startedAt + dayMs);
    expect(reset.reviewDueAt.getTime()).toBeLessThanOrEqual(Date.now() + dayMs);
    const rows = await getDb()
      .select()
      .from(glossaryReviews)
      .where(eq(glossaryReviews.termId, termId));
    expect(rows.find((row) => row.userId === second.userId)).toMatchObject({
      reviewStage: 1,
      lastResult: "recalled",
      attemptCount: 1,
      recalledCount: 1,
    });
  });
});
