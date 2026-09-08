import "server-only";

import { addDays, format, parseISO } from "date-fns";
import { and, count, desc, eq, gte, lt, lte, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { getWeeklyReviewWeekStart } from "@/modules/reviews/domain";
import {
  users as learningProfiles,
  lessonProgress,
  studySessions,
  glossaryReviews,
  codingTestAttempts,
  assignmentInstances,
} from "@learning/lib/db/schema";

// This overview deliberately queries learning records without loading the MDX registry.
export async function getLearningOverview(userId: string, timeZone: string, now = new Date(), selectedWeek?: string) {
  const db = getDb();
  const weekStart = selectedWeek ?? getWeeklyReviewWeekStart(now, timeZone);
  const weekEnd = format(addDays(parseISO(weekStart), 7), "yyyy-MM-dd");
  const [[profile], [minutes], [lessons], [glossary], latestCoding, [assignments]] = await Promise.all([
    db.select({ weeklyGoalMinutes: learningProfiles.weeklyGoalMinutes }).from(learningProfiles).where(eq(learningProfiles.id, userId)).limit(1),
    db.select({ total: sql<number>`coalesce(sum(${studySessions.durationMinutes}), 0)::int` }).from(studySessions).where(and(eq(studySessions.userId, userId), gte(studySessions.studiedOn, weekStart), lt(studySessions.studiedOn, weekEnd))),
    db.select({ total: count() }).from(lessonProgress).where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.status, "completed"), lte(lessonProgress.reviewDueAt, now))),
    db.select({ total: count() }).from(glossaryReviews).where(and(eq(glossaryReviews.userId, userId), lte(glossaryReviews.reviewDueAt, now))),
    db.selectDistinctOn([codingTestAttempts.problemId], { due: codingTestAttempts.reviewDueAt }).from(codingTestAttempts).where(eq(codingTestAttempts.userId, userId)).orderBy(codingTestAttempts.problemId, desc(codingTestAttempts.createdAt)),
    db.select({ total: count() }).from(assignmentInstances).where(and(eq(assignmentInstances.userId, userId), eq(assignmentInstances.status, "needs_revision"))),
  ]);
  return {
    started: Boolean(profile), weekStart, minutes: minutes.total,
    goalMinutes: profile?.weeklyGoalMinutes ?? 900,
    dueLessons: lessons.total, dueGlossary: glossary.total,
    dueCoding: latestCoding.filter((attempt) => attempt.due <= now).length,
    revisions: assignments.total,
  };
}
