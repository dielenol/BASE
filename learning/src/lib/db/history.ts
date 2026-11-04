import { and, count, desc, eq, like, sql } from "drizzle-orm";
import type { z } from "zod";

import { users as lifeUsers } from "@/db/schema";
import {
  getLearningDate,
  learningPageSchema,
  learningWeekForDate,
  type learningAssignmentStatusSchema,
  type learningReviewInputSchema,
  type studySessionIdentitySchema,
  type studySessionInputSchema,
} from "@learning/lib/domain/calendar";
import { userFacingError } from "@learning/lib/errors/user-facing-error";
import { getDb } from "./client";
import { assignmentInstances, studySessions, submissions, weeklyReviews } from "./schema";

const PAGE_SIZE = 10;

export async function getLearningCalendar(userId: string, now = new Date()) {
  const [user] = await getDb().select({ timeZone: lifeUsers.timeZone }).from(lifeUsers).where(eq(lifeUsers.id, userId)).limit(1);
  const timeZone = user?.timeZone ?? "Asia/Seoul";
  const today = getLearningDate(now, timeZone);
  return { today, timeZone, weekStart: learningWeekForDate(today) };
}

function pagination(total: number, requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(learningPageSchema.parse(requestedPage), pageCount);
  return { total, pageCount, page, offset: (page - 1) * PAGE_SIZE };
}

export async function getStudySessionHistory(userId: string, requestedPage = 1) {
  const where = eq(studySessions.userId, userId);
  const [result] = await getDb().select({ total: count() }).from(studySessions).where(where);
  const page = pagination(result.total, requestedPage);
  const rows = await getDb().select().from(studySessions).where(where)
    .orderBy(desc(studySessions.studiedOn), desc(studySessions.createdAt), desc(studySessions.id))
    .limit(PAGE_SIZE).offset(page.offset);
  return { ...page, rows };
}

/** Every study session the owner linked to a language week; the caller aggregates per language. */
export async function getLanguageStudyRows(userId: string) {
  return getDb().select({
    lessonId: studySessions.lessonId,
    durationMinutes: studySessions.durationMinutes,
    studiedOn: studySessions.studiedOn,
    createdAt: studySessions.createdAt,
  }).from(studySessions).where(and(eq(studySessions.userId, userId), like(studySessions.lessonId, "language-%")));
}

export async function updateStudySession(userId: string, identity: z.infer<typeof studySessionIdentitySchema>, input: z.infer<typeof studySessionInputSchema>) {
  const [updated] = await getDb().update(studySessions).set({
    ...input,
    note: input.note || null,
    updatedAt: new Date(Math.max(Date.now(), new Date(identity.baseUpdatedAt).getTime() + 1)),
  }).where(and(
    eq(studySessions.userId, userId),
    eq(studySessions.id, identity.sessionId),
    sql`date_trunc('milliseconds', ${studySessions.updatedAt}) = ${new Date(identity.baseUpdatedAt)}`,
  )).returning({ id: studySessions.id });
  if (!updated) throw userFacingError("기록이 변경되었거나 삭제되었습니다. 최신 목록을 확인한 뒤 다시 시도하세요.");
  return updated;
}

export async function deleteStudySession(userId: string, identity: z.infer<typeof studySessionIdentitySchema>) {
  const [deleted] = await getDb().delete(studySessions).where(and(
    eq(studySessions.userId, userId),
    eq(studySessions.id, identity.sessionId),
    sql`date_trunc('milliseconds', ${studySessions.updatedAt}) = ${new Date(identity.baseUpdatedAt)}`,
  )).returning({ id: studySessions.id });
  if (!deleted) throw userFacingError("기록이 변경되었거나 삭제되었습니다. 최신 목록을 확인한 뒤 다시 시도하세요.");
  return deleted;
}

export async function getLearningWeeklyReview(userId: string, weekStart: string) {
  const [review] = await getDb().select().from(weeklyReviews)
    .where(and(eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, weekStart))).limit(1);
  return review;
}

export async function saveLearningWeeklyReview(userId: string, input: z.infer<typeof learningReviewInputSchema>) {
  const { baseUpdatedAt, ...values } = input;
  const updatedAt = new Date(Math.max(Date.now(), baseUpdatedAt ? new Date(baseUpdatedAt).getTime() + 1 : 0));
  const [saved] = baseUpdatedAt
    ? await getDb().update(weeklyReviews).set({ ...values, updatedAt }).where(and(
        eq(weeklyReviews.userId, userId), eq(weeklyReviews.weekStart, values.weekStart),
        sql`date_trunc('milliseconds', ${weeklyReviews.updatedAt}) = ${new Date(baseUpdatedAt)}`,
      )).returning({ id: weeklyReviews.id })
    : await getDb().insert(weeklyReviews).values({ userId, ...values, updatedAt })
      .onConflictDoNothing({ target: [weeklyReviews.userId, weeklyReviews.weekStart] }).returning({ id: weeklyReviews.id });
  if (!saved) throw userFacingError("다른 곳에서 회고가 먼저 저장되었습니다. 최신 회고를 확인한 뒤 다시 시도하세요.");
  return saved;
}

export async function getAssignmentHistory(userId: string, options: { page?: number; status?: z.infer<typeof learningAssignmentStatusSchema> } = {}) {
  const where = and(eq(assignmentInstances.userId, userId), options.status ? eq(assignmentInstances.status, options.status) : undefined);
  const [result] = await getDb().select({ total: count() }).from(assignmentInstances).where(where);
  const page = pagination(result.total, options.page ?? 1);
  const rows = await getDb().select().from(assignmentInstances).where(where)
    .orderBy(desc(assignmentInstances.updatedAt), desc(assignmentInstances.id)).limit(PAGE_SIZE).offset(page.offset);
  return { ...page, rows };
}

export async function getSubmissionHistory(userId: string, assignmentId: string, requestedPage = 1) {
  const where = and(eq(submissions.userId, userId), eq(submissions.assignmentInstanceId, assignmentId));
  const [result] = await getDb().select({ total: count() }).from(submissions).where(where);
  const page = pagination(result.total, requestedPage);
  const rows = await getDb().select().from(submissions).where(where)
    .orderBy(desc(submissions.createdAt), desc(submissions.id)).limit(PAGE_SIZE).offset(page.offset);
  return { ...page, rows };
}

export async function getOwnedSubmission(userId: string, assignmentId: string, submissionId: string) {
  const [submission] = await getDb().select().from(submissions).where(and(
    eq(submissions.userId, userId), eq(submissions.assignmentInstanceId, assignmentId), eq(submissions.id, submissionId),
  )).limit(1);
  return submission;
}
