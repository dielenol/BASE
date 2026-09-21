import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  notInArray,
  sql,
} from "drizzle-orm";

import { getDb } from "@/db/client";
import {
  projects,
  tasks,
  timeBlocks,
  weeklyReviews,
} from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getBusyMinutes } from "@/modules/calendar/layout";
import {
  getCalendarHealth,
  listCalendarEvents,
  listCalendars,
} from "@/modules/calendar/repository";
import {
  getEntryAggregationStatus,
  getOccurrences,
} from "@/modules/ledger/domain";
import { readLedgerPeriodState } from "@/modules/ledger/repository";
import {
  getExpenseComparison,
  getWeeklyReviewPeriod,
  getWeeklyReviewUtcRange,
  getWeeklyReviewWeekStart,
  listReviewDateKeys,
  sumOverlappingMinutes,
} from "@/modules/reviews/domain";
import type {
  CompleteWeeklyReviewInput,
  DeleteWeeklyReviewDraftInput,
  SaveWeeklyReviewDraftInput,
  UpdateCompletedWeeklyReviewInput,
} from "@/modules/reviews/schemas";
import type {
  WeeklyReviewPayload,
  WeeklyReviewSnapshotV1,
} from "@/modules/reviews/types";

const PROJECT_NAME_LIMIT = 10;
type ReviewRepositoryTransaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];
type ReviewReadDatabase = ReturnType<typeof getDb> | ReviewRepositoryTransaction;

export async function getWeeklyReviewPageState(userId: string) {
  const [activeRows, historyRows] = await Promise.all([
    getDb()
      .select()
      .from(weeklyReviews)
      .where(and(eq(weeklyReviews.userId, userId), isNull(weeklyReviews.completedAt)))
      .orderBy(asc(weeklyReviews.createdAt))
      .limit(1),
    getDb()
      .select()
      .from(weeklyReviews)
      .where(and(eq(weeklyReviews.userId, userId), isNotNull(weeklyReviews.completedAt)))
      .orderBy(desc(weeklyReviews.completedAt))
      .limit(12),
  ]);

  return {
    activeReview: activeRows[0] ? toWeeklyReviewPayload(activeRows[0]) : null,
    history: historyRows.map(toWeeklyReviewPayload),
  };
}

export async function saveWeeklyReviewDraft(
  userId: string,
  timeZone: string,
  input: SaveWeeklyReviewDraftInput,
  now = new Date(),
) {
  const [active] = await getDb()
    .select()
    .from(weeklyReviews)
    .where(and(eq(weeklyReviews.userId, userId), isNull(weeklyReviews.completedAt)))
    .limit(1);

  if (!active) {
    if (input.baseUpdatedAt) throw reviewSaveConflict();
    try {
      const [created] = await getDb()
        .insert(weeklyReviews)
        .values({
          userId,
          weekStart: getWeeklyReviewWeekStart(now, timeZone),
          currentStep: input.currentStep,
          wentWell: input.wentWell,
          blockers: input.blockers,
          focusItems: input.focusItems,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      return toWeeklyReviewPayload(created);
    } catch (error) {
      if (isUniqueViolation(error)) throw reviewSaveConflict();
      throw error;
    }
  }

  if (!input.baseUpdatedAt) {
    if (draftMatches(active, input)) return toWeeklyReviewPayload(active);
    throw reviewSaveConflict();
  }
  assertMatchingRevision(active.updatedAt, input.baseUpdatedAt);

  const [updated] = await getDb()
    .update(weeklyReviews)
    .set({
      currentStep: input.currentStep,
      wentWell: input.wentWell,
      blockers: input.blockers,
      focusItems: input.focusItems,
      updatedAt: nextRevisionAt(active.updatedAt, now),
    })
    .where(and(
      eq(weeklyReviews.id, active.id),
      eq(weeklyReviews.userId, userId),
      isNull(weeklyReviews.completedAt),
      revisionMatches(input.baseUpdatedAt),
    ))
    .returning();
  if (!updated) throw reviewSaveConflict();
  return toWeeklyReviewPayload(updated);
}

export async function completeWeeklyReview(
  userId: string,
  timeZone: string,
  reviewId: string,
  input: CompleteWeeklyReviewInput,
  now = new Date(),
) {
  const database = getDb();
  try {
    return await database.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(weeklyReviews)
        .where(and(eq(weeklyReviews.id, reviewId), eq(weeklyReviews.userId, userId)))
        .limit(1)
        .for("update");
      if (!existing) throw reviewNotFound();
      if (existing.completedAt) return toWeeklyReviewPayload(existing);
      if (!input.baseUpdatedAt) throw reviewSaveConflict();
      assertMatchingRevision(existing.updatedAt, input.baseUpdatedAt);

      const snapshot = await buildWeeklyReviewSnapshot(
        userId,
        timeZone,
        existing.weekStart,
        now,
        tx,
        true,
      );
      const [completed] = await tx
        .update(weeklyReviews)
        .set({
          currentStep: 5,
          wentWell: input.wentWell,
          blockers: input.blockers,
          focusItems: input.focusItems,
          snapshot,
          completedAt: now,
          updatedAt: nextRevisionAt(existing.updatedAt, now),
        })
        .where(and(
          eq(weeklyReviews.id, reviewId),
          eq(weeklyReviews.userId, userId),
          isNull(weeklyReviews.completedAt),
          revisionMatches(input.baseUpdatedAt),
        ))
        .returning();
      if (!completed) throw reviewSaveConflict();
      return toWeeklyReviewPayload(completed);
    }, { isolationLevel: "repeatable read" });
  } catch (error) {
    if (!hasDatabaseCode(error, "40001")) throw error;
    const [latest] = await database
      .select()
      .from(weeklyReviews)
      .where(and(eq(weeklyReviews.id, reviewId), eq(weeklyReviews.userId, userId)))
      .limit(1);
    if (latest?.completedAt) return toWeeklyReviewPayload(latest);
    throw error;
  }
}

export async function updateCompletedWeeklyReview(
  userId: string,
  reviewId: string,
  input: UpdateCompletedWeeklyReviewInput,
  now = new Date(),
) {
  const [existing] = await getDb()
    .select()
    .from(weeklyReviews)
    .where(and(eq(weeklyReviews.id, reviewId), eq(weeklyReviews.userId, userId)))
    .limit(1);
  if (!existing) throw reviewNotFound();
  if (!existing.completedAt) {
    throw new PublicHttpError(409, "REVIEW_NOT_COMPLETED", "완료된 리뷰만 수정할 수 있습니다.");
  }
  assertMatchingRevision(existing.updatedAt, input.baseUpdatedAt);

  const [updated] = await getDb()
    .update(weeklyReviews)
    .set({
      wentWell: input.wentWell,
      blockers: input.blockers,
      updatedAt: nextRevisionAt(existing.updatedAt, now),
    })
    .where(and(
      eq(weeklyReviews.id, reviewId),
      eq(weeklyReviews.userId, userId),
      isNotNull(weeklyReviews.completedAt),
      revisionMatches(input.baseUpdatedAt),
    ))
    .returning();
  if (updated) return toWeeklyReviewPayload(updated);
  throw reviewSaveConflict();
}

export async function deleteWeeklyReviewDraft(
  userId: string,
  reviewId: string,
  input: DeleteWeeklyReviewDraftInput,
) {
  const [deleted] = await getDb()
    .delete(weeklyReviews)
    .where(and(
      eq(weeklyReviews.id, reviewId),
      eq(weeklyReviews.userId, userId),
      isNull(weeklyReviews.completedAt),
      revisionMatches(input.baseUpdatedAt),
    ))
    .returning({ id: weeklyReviews.id });
  if (deleted) return deleted;

  const [existing] = await getDb()
    .select({ id: weeklyReviews.id, completedAt: weeklyReviews.completedAt })
    .from(weeklyReviews)
    .where(and(eq(weeklyReviews.id, reviewId), eq(weeklyReviews.userId, userId)))
    .limit(1);
  if (!existing) throw reviewNotFound();
  if (!existing.completedAt) throw reviewSaveConflict();
  throw new PublicHttpError(409, "REVIEW_ALREADY_COMPLETED", "완료된 리뷰는 삭제할 수 없습니다.");
}

export function getWeeklyReviewPreview(
  userId: string,
  timeZone: string,
  weekStart: string,
  now = new Date(),
) {
  return buildWeeklyReviewSnapshot(userId, timeZone, weekStart, now);
}

async function buildWeeklyReviewSnapshot(
  userId: string,
  timeZone: string,
  weekStart: string,
  now: Date,
  database: ReviewReadDatabase = getDb(),
  serializeReads = false,
): Promise<WeeklyReviewSnapshotV1> {
  const period = getWeeklyReviewPeriod(weekStart, now, timeZone);
  const range = getWeeklyReviewUtcRange(period.weekStart, period.periodEnd, timeZone);
  const completedTaskFilter = and(
    isNull(tasks.parentTaskId),
    isNull(tasks.deletedAt),
    gte(tasks.completedAt, range.startsAt),
    lt(tasks.completedAt, range.endsAt),
  );
  const taskMetricsPromise = database
    .select({
      createdCount: sql<number>`count(*) filter (where ${tasks.parentTaskId} is null and ${tasks.deletedAt} is null and ${tasks.createdAt} >= ${range.startsAt} and ${tasks.createdAt} < ${range.endsAt})::int`,
      completedCount: sql<number>`count(*) filter (where ${completedTaskFilter})::int`,
      completedEstimatedMinutes: sql<number>`coalesce(sum(${tasks.durationMinutes}) filter (where ${completedTaskFilter}), 0)::int`,
      completedUnestimatedCount: sql<number>`count(*) filter (where ${completedTaskFilter} and ${tasks.durationMinutes} is null)::int`,
      outstandingCount: sql<number>`count(*) filter (where ${tasks.parentTaskId} is null and ${tasks.deletedAt} is null and ${tasks.status} not in ('inbox', 'done', 'canceled', 'skipped') and (${tasks.plannedOn} <= ${period.periodEnd} or ${tasks.dueOn} <= ${period.periodEnd} or (${tasks.status} = 'active' and ${tasks.plannedOn} is null and ${tasks.dueOn} is null)))::int`,
    })
    .from(tasks)
    .where(eq(tasks.userId, userId));

  const progressedTaskCount = sql<number>`count(${tasks.id})::int`;
  const progressedProjectsPromise = database
    .select({ name: projects.name, completedTaskCount: progressedTaskCount })
    .from(projects)
    .innerJoin(tasks, and(eq(tasks.projectId, projects.id), eq(tasks.userId, userId)))
    .where(and(
      eq(projects.userId, userId),
      isNull(projects.deletedAt),
      isNull(tasks.parentTaskId),
      isNull(tasks.deletedAt),
      gte(tasks.completedAt, range.startsAt),
      lt(tasks.completedAt, range.endsAt),
    ))
    .groupBy(projects.id)
    .orderBy(desc(progressedTaskCount), asc(projects.name));

  const completedProjectsPromise = database
    .select({ count: sql<number>`count(*)::int` })
    .from(projects)
    .where(and(
      eq(projects.userId, userId),
      isNull(projects.deletedAt),
      gte(projects.completedAt, range.startsAt),
      lt(projects.completedAt, range.endsAt),
    ));

  const openTaskCount = sql<number>`count(${tasks.id})::int`;
  const noNextActionProjectsPromise = database
    .select({ name: projects.name, openTaskCount })
    .from(projects)
    .leftJoin(tasks, and(
      eq(tasks.projectId, projects.id),
      eq(tasks.userId, userId),
      isNull(tasks.deletedAt),
      notInArray(tasks.status, ["done", "canceled", "skipped"]),
    ))
    .where(and(
      eq(projects.userId, userId),
      eq(projects.status, "active"),
      isNull(projects.deletedAt),
    ))
    .groupBy(projects.id)
    .having(eq(openTaskCount, 0))
    .orderBy(asc(projects.name));

  const blockRowsPromise = database
    .select({ startsAt: timeBlocks.startsAt, endsAt: timeBlocks.endsAt })
    .from(timeBlocks)
    .where(and(
      eq(timeBlocks.userId, userId),
      lt(timeBlocks.startsAt, range.endsAt),
      gte(timeBlocks.endsAt, range.startsAt),
    ));

  const [
    taskMetricRows,
    progressedProjects,
    completedProjectRows,
    noNextActionProjects,
    blockRows,
    calendar,
    ledger,
  ] = serializeReads
    ? [
        await taskMetricsPromise,
        await progressedProjectsPromise,
        await completedProjectsPromise,
        await noNextActionProjectsPromise,
        await blockRowsPromise,
        await readCalendarMetrics(
          userId,
          timeZone,
          period.weekStart,
          period.periodEnd,
          range,
          database,
          true,
        ),
        await readLedgerMetrics(
          userId,
          period.weekStart,
          period.periodEnd,
          period.previousStart,
          period.previousEnd,
          database,
          true,
        ),
      ]
    : await Promise.all([
        taskMetricsPromise,
        progressedProjectsPromise,
        completedProjectsPromise,
        noNextActionProjectsPromise,
        blockRowsPromise,
        readCalendarMetrics(
          userId,
          timeZone,
          period.weekStart,
          period.periodEnd,
          range,
          database,
          false,
        ),
        readLedgerMetrics(
          userId,
          period.weekStart,
          period.periodEnd,
          period.previousStart,
          period.previousEnd,
          database,
          false,
        ),
      ]);
  const taskMetrics = taskMetricRows[0] ?? {
    createdCount: 0,
    completedCount: 0,
    completedEstimatedMinutes: 0,
    completedUnestimatedCount: 0,
    outstandingCount: 0,
  };

  return {
    version: 1,
    period: {
      weekStart: period.weekStart,
      periodEnd: period.periodEnd,
      timeZone,
      capturedAt: now.toISOString(),
    },
    tasks: taskMetrics,
    projects: {
      progressedCount: progressedProjects.length,
      progressedNames: progressedProjects.slice(0, PROJECT_NAME_LIMIT).map((project) => project.name),
      completedCount: completedProjectRows[0]?.count ?? 0,
      noNextActionCount: noNextActionProjects.length,
      noNextActionNames: noNextActionProjects.slice(0, PROJECT_NAME_LIMIT).map((project) => project.name),
    },
    calendar: {
      ...calendar,
      taskBlockMinutes: sumOverlappingMinutes(blockRows, range),
    },
    ledger,
  };
}

async function readCalendarMetrics(
  userId: string,
  timeZone: string,
  periodStart: string,
  periodEnd: string,
  range: { startsAt: Date; endsAt: Date },
  database: ReviewReadDatabase,
  serializeReads: boolean,
) {
  const calendarsPromise = listCalendars(userId, database);
  const [health, events] = serializeReads
    ? [
        await getCalendarHealth(userId, calendarsPromise, database, true),
        await listCalendarEvents(userId, range.startsAt, range.endsAt, database),
      ]
    : await Promise.all([
        getCalendarHealth(userId, calendarsPromise, database, false),
        listCalendarEvents(userId, range.startsAt, range.endsAt, database),
      ]);
  if (!health.canReadEvents) {
    return { status: "unavailable" as const, busyMinutes: null };
  }
  const busyEvents = events.filter((event) => event.busy);
  return {
    status: "available" as const,
    busyMinutes: listReviewDateKeys(periodStart, periodEnd).reduce(
      (sum, day) => sum + getBusyMinutes(busyEvents, day, timeZone),
      0,
    ),
  };
}

async function readLedgerMetrics(
  userId: string,
  periodStart: string,
  periodEnd: string,
  previousStart: string,
  previousEnd: string,
  database: ReviewReadDatabase,
  serializeReads: boolean,
) {
  const dates = [periodStart, periodEnd, previousStart, previousEnd].sort();
  const state = await readLedgerPeriodState(userId, {
    startDate: dates[0],
    endDate: dates[dates.length - 1],
  }, {
    includeImportReview: false,
    includeClassificationSuggestions: false,
  }, database, serializeReads);
  const current = summarizeLedgerOccurrences(getOccurrences(state.entries, periodStart, periodEnd, state.creditCards));
  const previous = summarizeLedgerOccurrences(getOccurrences(state.entries, previousStart, previousEnd, state.creditCards));
  return {
    ...current,
    previousComparableExpense: previous.expense,
    ...getExpenseComparison(current.expense, previous.expense),
  };
}

function summarizeLedgerOccurrences(
  occurrences: ReturnType<typeof getOccurrences>,
) {
  const included = occurrences.filter((entry) => getEntryAggregationStatus(entry) === "included");
  const income = included
    .filter((entry) => entry.kind === "income")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const expense = included
    .filter((entry) => entry.kind === "expense")
    .reduce((sum, entry) => sum + entry.amount, 0);
  return { income, expense, cashFlow: income - expense };
}

function toWeeklyReviewPayload(
  review: typeof weeklyReviews.$inferSelect,
): WeeklyReviewPayload {
  return {
    id: review.id,
    weekStart: review.weekStart,
    currentStep: review.currentStep,
    wentWell: review.wentWell,
    blockers: review.blockers,
    focusItems: review.focusItems,
    snapshot: review.snapshot,
    completedAt: review.completedAt?.toISOString() ?? null,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
  };
}

function draftMatches(
  review: typeof weeklyReviews.$inferSelect,
  input: SaveWeeklyReviewDraftInput,
) {
  return review.currentStep === input.currentStep &&
    review.wentWell === input.wentWell &&
    review.blockers === input.blockers &&
    review.focusItems.every((item, index) => item === input.focusItems[index]);
}

function assertMatchingRevision(updatedAt: Date, baseUpdatedAt: string) {
  if (updatedAt.getTime() !== new Date(baseUpdatedAt).getTime()) {
    throw reviewSaveConflict();
  }
}

function nextRevisionAt(previous: Date, now: Date) {
  return new Date(Math.max(now.getTime(), previous.getTime() + 1));
}

function revisionMatches(baseUpdatedAt: string) {
  const startsAt = new Date(baseUpdatedAt);
  return and(
    gte(weeklyReviews.updatedAt, startsAt),
    lt(weeklyReviews.updatedAt, new Date(startsAt.getTime() + 1)),
  );
}

function reviewSaveConflict() {
  return new PublicHttpError(
    409,
    "REVIEW_SAVE_CONFLICT",
    "다른 곳에서 리뷰가 변경되었습니다. 새로고침한 뒤 다시 시도해주세요.",
  );
}

function reviewNotFound() {
  return new PublicHttpError(404, "REVIEW_NOT_FOUND", "주간 리뷰를 찾을 수 없습니다.");
}

function isUniqueViolation(error: unknown): boolean {
  return hasDatabaseCode(error, "23505");
}

function hasDatabaseCode(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("code" in error && error.code === code) return true;
  return "cause" in error && hasDatabaseCode(error.cause, code);
}
