import { and, eq, sql } from "drizzle-orm";

import {
  nextGlossaryReview,
  type GlossaryRecallResult,
} from "@learning/lib/glossary/review";
import { getDb } from "./client";
import { glossaryReviews } from "./schema";

export async function recordGlossaryRecall(input: {
  userId: string;
  termId: string;
  result: GlossaryRecallResult;
}) {
  return getDb().transaction(async (tx) => {
    // A term may not have a row yet. Serialize the first insert as well as updates.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`glossary-review:${input.userId}:${input.termId}`}))`,
    );
    const [existing] = await tx
      .select({ reviewStage: glossaryReviews.reviewStage })
      .from(glossaryReviews)
      .where(
        and(
          eq(glossaryReviews.userId, input.userId),
          eq(glossaryReviews.termId, input.termId),
        ),
      )
      .limit(1);
    const schedule = nextGlossaryReview(
      input.result,
      existing?.reviewStage ?? 0,
    );
    const recalledIncrement = input.result === "recalled" ? 1 : 0;

    const [review] = await tx
      .insert(glossaryReviews)
      .values({
        userId: input.userId,
        termId: input.termId,
        lastResult: input.result,
        ...schedule,
        recalledCount: recalledIncrement,
        attemptCount: 1,
      })
      .onConflictDoUpdate({
        target: [glossaryReviews.userId, glossaryReviews.termId],
        set: {
          lastResult: input.result,
          ...schedule,
          recalledCount: sql`${glossaryReviews.recalledCount} + ${recalledIncrement}`,
          attemptCount: sql`${glossaryReviews.attemptCount} + 1`,
          updatedAt: new Date(),
        },
      })
      .returning();
    return review!;
  });
}
