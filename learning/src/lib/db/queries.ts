import { and, count, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";

import type { AssignmentSpec, FeedbackReport } from "@learning/lib/content/schemas";
import { getLearningDate, getLearningWeekStart, shiftLearningDate } from "@learning/lib/domain/calendar";
import { getDb } from "./client";
import { getLearningCalendar } from "./history";
import {
  aiRuns,
  assignmentInstances,
  codingTestAttempts,
  diagnosticAttempts,
  lessonCheckAttempts,
  lessonProgress,
  studySessions,
  submissions,
  users,
  weeklyReviews,
} from "./schema";

export function getKoreanDate(date = new Date()) {
  return getLearningDate(date);
}

export function getWeekStart(date = new Date()) {
  return getLearningWeekStart(date);
}

export async function ensureUser(userId: string) {
  const db = getDb();
  await db.insert(users).values({ id: userId }).onConflictDoNothing();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) throw new Error("사용자 레코드를 만들 수 없습니다.");
  return user;
}

export async function getUserSettings(userId: string) {
  const db = getDb();
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user;
}

export async function getProgressRows(userId: string) {
  return getDb()
    .select()
    .from(lessonProgress)
    .where(eq(lessonProgress.userId, userId));
}

export async function getLessonProgress(userId: string, lessonId: string) {
  const [progress] = await getDb()
    .select()
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.lessonId, lessonId),
      ),
    )
    .limit(1);
  return progress;
}

export async function getLatestLessonCheckAttempt(
  userId: string,
  lessonId: string,
) {
  const [attempt] = await getDb()
    .select()
    .from(lessonCheckAttempts)
    .where(
      and(
        eq(lessonCheckAttempts.userId, userId),
        eq(lessonCheckAttempts.lessonId, lessonId),
      ),
    )
    .orderBy(desc(lessonCheckAttempts.createdAt))
    .limit(1);
  return attempt;
}

export async function hasPassedLessonCheck(userId: string, lessonId: string) {
  const [attempt] = await getDb()
    .select({ id: lessonCheckAttempts.id })
    .from(lessonCheckAttempts)
    .where(
      and(
        eq(lessonCheckAttempts.userId, userId),
        eq(lessonCheckAttempts.lessonId, lessonId),
        eq(lessonCheckAttempts.passed, true),
      ),
    )
    .limit(1);
  return Boolean(attempt);
}

export async function getDueReviewRows(userId: string, limit = 4) {
  return getDb()
    .select()
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        eq(lessonProgress.status, "completed"),
        lte(lessonProgress.reviewDueAt, new Date()),
      ),
    )
    .orderBy(lessonProgress.reviewDueAt)
    .limit(limit);
}

export async function getVerifiedTemplateIds(
  userId: string,
  templateIds: readonly string[],
) {
  if (templateIds.length === 0) return [];
  const rows = await getDb()
    .select({ templateId: assignmentInstances.templateId })
    .from(assignmentInstances)
    .where(
      and(
        eq(assignmentInstances.userId, userId),
        eq(assignmentInstances.status, "verified"),
        inArray(assignmentInstances.templateId, [...templateIds]),
      ),
    );
  return rows.flatMap((row) => (row.templateId ? [row.templateId] : []));
}

export async function getLatestDiagnostic(userId: string) {
  const [diagnostic] = await getDb()
    .select()
    .from(diagnosticAttempts)
    .where(eq(diagnosticAttempts.userId, userId))
    .orderBy(desc(diagnosticAttempts.createdAt))
    .limit(1);
  return diagnostic;
}

export async function getWeeklyStudyMinutes(userId: string, selectedWeek?: string) {
  const week = selectedWeek ?? (await getLearningCalendar(userId)).weekStart;
  const [result] = await getDb()
    .select({
      minutes: sql<number>`coalesce(sum(${studySessions.durationMinutes}), 0)::int`,
    })
    .from(studySessions)
    .where(
      and(
        eq(studySessions.userId, userId),
        gte(studySessions.studiedOn, week),
        lt(studySessions.studiedOn, shiftLearningDate(week, 7)),
      ),
    );
  return result?.minutes ?? 0;
}

/** 이번 주 학습 시간을 활동 유형별로 나눈 합계. */
export async function getWeeklyMinutesByActivity(userId: string, selectedWeek?: string) {
  const week = selectedWeek ?? (await getLearningCalendar(userId)).weekStart;
  const rows = await getDb()
    .select({
      activityType: studySessions.activityType,
      minutes: sql<number>`coalesce(sum(${studySessions.durationMinutes}), 0)::int`,
    })
    .from(studySessions)
    .where(
      and(
        eq(studySessions.userId, userId),
        gte(studySessions.studiedOn, week),
        lt(studySessions.studiedOn, shiftLearningDate(week, 7)),
      ),
    )
    .groupBy(studySessions.activityType);

  return new Map(rows.map((row) => [row.activityType, row.minutes]));
}

/** 누적 약점 집계용. 개인 사용자 규모라 전체 시도를 그대로 읽는다. */
export async function getAllLessonCheckAttempts(userId: string) {
  return getDb()
    .select({
      lessonId: lessonCheckAttempts.lessonId,
      answers: lessonCheckAttempts.answers,
      score: lessonCheckAttempts.score,
      createdAt: lessonCheckAttempts.createdAt,
    })
    .from(lessonCheckAttempts)
    .where(eq(lessonCheckAttempts.userId, userId))
    .orderBy(lessonCheckAttempts.createdAt);
}

export async function getRecentAssignments(userId: string, limit = 5) {
  return getDb()
    .select()
    .from(assignmentInstances)
    .where(eq(assignmentInstances.userId, userId))
    .orderBy(desc(assignmentInstances.updatedAt))
    .limit(limit);
}

export async function getAssignment(userId: string, assignmentId: string) {
  const [assignment] = await getDb()
    .select()
    .from(assignmentInstances)
    .where(
      and(
        eq(assignmentInstances.userId, userId),
        eq(assignmentInstances.id, assignmentId),
      ),
    )
    .limit(1);
  return assignment;
}

export async function getLatestSubmission(
  userId: string,
  assignmentId: string,
) {
  const [submission] = await getDb()
    .select()
    .from(submissions)
    .where(
      and(
        eq(submissions.userId, userId),
        eq(submissions.assignmentInstanceId, assignmentId),
      ),
    )
    .orderBy(desc(submissions.createdAt), desc(submissions.id))
    .limit(1);
  return submission;
}

export async function getLatestWeeklyReview(userId: string) {
  const [review] = await getDb()
    .select()
    .from(weeklyReviews)
    .where(eq(weeklyReviews.userId, userId))
    .orderBy(desc(weeklyReviews.weekStart))
    .limit(1);
  return review;
}

export async function getLatestCodingTestAttempts(
  userId: string,
  problemIds?: readonly string[],
) {
  if (problemIds?.length === 0) return [];

  return getDb()
    .selectDistinctOn([codingTestAttempts.problemId])
    .from(codingTestAttempts)
    .where(
      and(
        eq(codingTestAttempts.userId, userId),
        problemIds
          ? inArray(codingTestAttempts.problemId, [...problemIds])
          : undefined,
      ),
    )
    .orderBy(codingTestAttempts.problemId, desc(codingTestAttempts.createdAt));
}

export async function getCodingTestAttemptHistory(
  userId: string,
  problemId: string,
  limit = 5,
) {
  return getDb()
    .select()
    .from(codingTestAttempts)
    .where(
      and(
        eq(codingTestAttempts.userId, userId),
        eq(codingTestAttempts.problemId, problemId),
      ),
    )
    .orderBy(desc(codingTestAttempts.createdAt))
    .limit(limit);
}

export async function getAiUsageToday(userId: string) {
  const today = getKoreanDate();
  const [result] = await getDb()
    .select({ value: count() })
    .from(aiRuns)
    .where(
      and(
        eq(aiRuns.userId, userId),
        eq(aiRuns.countsTowardLimit, true),
        gte(aiRuns.createdAt, new Date(`${today}T00:00:00+09:00`)),
      ),
    );
  return result?.value ?? 0;
}

export async function createAssignment(input: {
  userId: string;
  templateId?: string;
  lessonId: string;
  source: "template" | "ai";
  difficulty: string;
  spec: AssignmentSpec;
}) {
  const db = getDb();
  if (input.templateId) {
    const [assignment] = await db
      .insert(assignmentInstances)
      .values({ ...input, status: "in_progress" })
      .onConflictDoUpdate({
        target: [assignmentInstances.userId, assignmentInstances.templateId],
        set: { updatedAt: new Date() },
      })
      .returning();
    return assignment;
  }

  const [assignment] = await db
    .insert(assignmentInstances)
    .values({ ...input, status: "in_progress" })
    .returning();
  return assignment;
}

export async function recordAiRun(input: {
  userId: string;
  purpose: "assignment" | "hint" | "feedback";
  modelId: string;
  promptVersion: string;
  status: "succeeded" | "failed" | "fallback";
  countsTowardLimit?: boolean;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
  errorCode?: string;
  responseJson?: unknown;
}) {
  await getDb().insert(aiRuns).values(input);
}

export async function reserveAiRun(input: {
  userId: string;
  purpose: "assignment" | "hint" | "feedback";
  modelId: string;
  promptVersion: string;
  limit: number;
}) {
  if (input.limit <= 0) return null;
  return getDb().transaction(async (tx) => {
    const today = getKoreanDate();
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`ai-limit:${input.userId}:${today}`}))`,
    );
    const [usage] = await tx
      .select({ value: count() })
      .from(aiRuns)
      .where(
        and(
          eq(aiRuns.userId, input.userId),
          eq(aiRuns.countsTowardLimit, true),
          gte(aiRuns.createdAt, new Date(`${today}T00:00:00+09:00`)),
        ),
      );
    if ((usage?.value ?? 0) >= input.limit) return null;

    const [run] = await tx
      .insert(aiRuns)
      .values({
        userId: input.userId,
        purpose: input.purpose,
        modelId: input.modelId,
        promptVersion: input.promptVersion,
        status: "started",
        countsTowardLimit: true,
        latencyMs: 0,
      })
      .returning({ id: aiRuns.id });
    return run?.id ?? null;
  });
}

export async function finishAiRun(input: {
  id: string;
  userId: string;
  status: "succeeded" | "failed" | "fallback";
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
  errorCode?: string;
  responseJson?: unknown;
}) {
  const [run] = await getDb()
    .update(aiRuns)
    .set({
      status: input.status,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      latencyMs: input.latencyMs,
      errorCode: input.errorCode,
      responseJson: input.responseJson,
    })
    .where(
      and(
        eq(aiRuns.id, input.id),
        eq(aiRuns.userId, input.userId),
        eq(aiRuns.status, "started"),
      ),
    )
    .returning({ id: aiRuns.id });
  return run;
}

export async function saveFeedback(input: {
  userId: string;
  submissionId: string;
  feedback: FeedbackReport;
}) {
  const [updated] = await getDb()
    .update(submissions)
    .set({ aiFeedback: input.feedback, updatedAt: new Date() })
    .where(
      and(
        eq(submissions.userId, input.userId),
        eq(submissions.id, input.submissionId),
      ),
    )
    .returning();
  return updated;
}
