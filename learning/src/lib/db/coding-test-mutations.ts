import { and, count, eq, sql } from "drizzle-orm";

import type {
  CodingTestAttemptInput,
  CodingTestResult,
} from "@learning/lib/coding-tests/schemas";
import { getDb } from "./client";
import { codingTestAttempts, studySessions } from "./schema";

export const CODING_TEST_REVIEW_INTERVAL_DAYS = [3, 7, 14, 30] as const;

export function getCodingTestReviewSchedule(
  result: CodingTestResult,
  previousSolvedAttempts: number,
  now = new Date(),
) {
  const reviewStage =
    result === "solved"
      ? Math.min(
          Math.max(previousSolvedAttempts, 0),
          CODING_TEST_REVIEW_INTERVAL_DAYS.length - 1,
        )
      : 0;
  const intervalDays =
    result === "solved" ? CODING_TEST_REVIEW_INTERVAL_DAYS[reviewStage]! : 1;

  return {
    reviewStage,
    reviewDueAt: new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000),
  };
}

export async function recordCodingTestAttempt(input: {
  userId: string;
  unitId: string;
  studiedOn: string;
  attempt: CodingTestAttemptInput;
}) {
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`coding-test:${input.userId}:${input.attempt.problemId}`}))`,
    );
    const [existing] = await tx
      .select()
      .from(codingTestAttempts)
      .where(
        and(
          eq(codingTestAttempts.userId, input.userId),
          eq(codingTestAttempts.idempotencyKey, input.attempt.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) return { attempt: existing, duplicate: true };

    const [solvedCount] = await tx
      .select({ value: count() })
      .from(codingTestAttempts)
      .where(
        and(
          eq(codingTestAttempts.userId, input.userId),
          eq(codingTestAttempts.problemId, input.attempt.problemId),
          eq(codingTestAttempts.result, "solved"),
        ),
      );
    const schedule = getCodingTestReviewSchedule(
      input.attempt.result,
      solvedCount?.value ?? 0,
    );
    const [attempt] = await tx
      .insert(codingTestAttempts)
      .values({
        userId: input.userId,
        unitId: input.unitId,
        problemId: input.attempt.problemId,
        idempotencyKey: input.attempt.idempotencyKey,
        result: input.attempt.result,
        language: input.attempt.language,
        durationMinutes: input.attempt.durationMinutes,
        solutionUrl: input.attempt.solutionUrl || null,
        approach: input.attempt.approach,
        timeComplexity: input.attempt.timeComplexity,
        spaceComplexity: input.attempt.spaceComplexity,
        testEvidence: input.attempt.testEvidence,
        reflection: input.attempt.reflection,
        ...schedule,
      })
      .returning();

    await tx.insert(studySessions).values({
      userId: input.userId,
      lessonId: input.attempt.problemId,
      activityType: "practice",
      source: "coding_test",
      durationMinutes: input.attempt.durationMinutes,
      note: `코딩 테스트 · ${input.attempt.problemId} · ${input.attempt.result}`,
      studiedOn: input.studiedOn,
    });

    return { attempt, duplicate: false };
  });
}
