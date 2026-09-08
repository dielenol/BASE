import { desc, eq } from "drizzle-orm";

import { getDb } from "./client";
import {
  careerStories,
  glossaryReviews,
  submissions,
  weeklyReviews,
} from "./schema";

export async function getCareerStories(userId: string) {
  return getDb()
    .select()
    .from(careerStories)
    .where(eq(careerStories.userId, userId))
    .orderBy(desc(careerStories.updatedAt));
}

/** 증거 카드를 채울 때 참고할 최근 기록. 저장된 원문을 그대로 보여 준다. */
export async function getCareerEvidenceSources(userId: string, limit = 5) {
  const db = getDb();
  const [recentSubmissions, recentReviews] = await Promise.all([
    db
      .select({
        id: submissions.id,
        implementationSummary: submissions.implementationSummary,
        testEvidence: submissions.testEvidence,
        reflection: submissions.reflection,
        createdAt: submissions.createdAt,
      })
      .from(submissions)
      .where(eq(submissions.userId, userId))
      .orderBy(desc(submissions.createdAt))
      .limit(limit),
    db
      .select({
        id: weeklyReviews.id,
        weekStart: weeklyReviews.weekStart,
        wins: weeklyReviews.wins,
        blockers: weeklyReviews.blockers,
      })
      .from(weeklyReviews)
      .where(eq(weeklyReviews.userId, userId))
      .orderBy(desc(weeklyReviews.weekStart))
      .limit(limit),
  ]);

  return { submissions: recentSubmissions, weeklyReviews: recentReviews };
}

export async function getGlossaryReviewRows(userId: string) {
  return getDb()
    .select({
      termId: glossaryReviews.termId,
      reviewStage: glossaryReviews.reviewStage,
      reviewDueAt: glossaryReviews.reviewDueAt,
      lastResult: glossaryReviews.lastResult,
      recalledCount: glossaryReviews.recalledCount,
      attemptCount: glossaryReviews.attemptCount,
    })
    .from(glossaryReviews)
    .where(eq(glossaryReviews.userId, userId));
}
