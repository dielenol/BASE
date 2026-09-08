export type GlossaryRecallResult = "again" | "recalled";

/** stage 0은 "다시" 판정 직후, 이후 단계마다 간격이 늘어난다. */
export const GLOSSARY_REVIEW_INTERVAL_DAYS = [1, 3, 7, 14, 30] as const;

export const GLOSSARY_MAX_REVIEW_STAGE =
  GLOSSARY_REVIEW_INTERVAL_DAYS.length - 1;

const DAY_MS = 24 * 60 * 60 * 1000;

export function nextGlossaryReview(
  result: GlossaryRecallResult,
  previousStage: number,
  now = new Date(),
) {
  const safeStage = Number.isFinite(previousStage)
    ? Math.min(
        Math.max(Math.trunc(previousStage), 0),
        GLOSSARY_MAX_REVIEW_STAGE,
      )
    : 0;
  const reviewStage =
    result === "recalled"
      ? Math.min(safeStage + 1, GLOSSARY_MAX_REVIEW_STAGE)
      : 0;

  return {
    reviewStage,
    reviewDueAt: new Date(
      now.getTime() + GLOSSARY_REVIEW_INTERVAL_DAYS[reviewStage]! * DAY_MS,
    ),
  };
}

export type GlossaryReviewRow = {
  termId: string;
  reviewStage: number;
  reviewDueAt: Date;
};

/**
 * 복습 대상 선정 순서: 기한이 지난 항목 먼저, 그다음 아직 한 번도 보지 않은 항목.
 * 아직 기한이 오지 않은 항목은 큐에 넣지 않는다.
 */
export function selectGlossaryQueue(
  termIds: readonly string[],
  rows: readonly GlossaryReviewRow[],
  limit: number,
  now = new Date(),
) {
  const byTerm = new Map(rows.map((row) => [row.termId, row]));
  const due = termIds.filter((termId) => {
    const row = byTerm.get(termId);
    return row !== undefined && row.reviewDueAt <= now;
  });
  const unseen = termIds.filter((termId) => !byTerm.has(termId));

  return [...due, ...unseen].slice(0, Math.max(limit, 0));
}

export function summarizeGlossaryReviews(
  totalTerms: number,
  rows: readonly GlossaryReviewRow[],
  now = new Date(),
) {
  const dueCount = rows.filter((row) => row.reviewDueAt <= now).length;
  const startedCount = rows.length;

  return {
    totalTerms,
    startedCount,
    unseenCount: Math.max(totalTerms - startedCount, 0),
    dueCount,
    masteredCount: rows.filter(
      (row) => row.reviewStage >= GLOSSARY_MAX_REVIEW_STAGE,
    ).length,
  };
}
