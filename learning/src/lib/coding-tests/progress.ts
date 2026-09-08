import type { CodingTestResult } from "./schemas";

export type CodingTestAttemptSummary = {
  problemId: string;
  result: CodingTestResult;
  reviewDueAt: Date;
};

export function toCodingTestAttemptMap(
  attempts: readonly CodingTestAttemptSummary[],
) {
  return new Map(attempts.map((attempt) => [attempt.problemId, attempt]));
}

export function isCodingTestReviewDue(
  attempt: CodingTestAttemptSummary | undefined,
  now = new Date(),
) {
  return Boolean(attempt && attempt.reviewDueAt <= now);
}

export function getCodingTestUnitStatus(
  problemIds: readonly string[],
  attempts: ReadonlyMap<string, CodingTestAttemptSummary>,
) {
  const unitAttempts = problemIds.flatMap((problemId) => {
    const attempt = attempts.get(problemId);
    return attempt ? [attempt] : [];
  });
  if (
    problemIds.length > 0 &&
    problemIds.every(
      (problemId) => attempts.get(problemId)?.result === "solved",
    )
  ) {
    return "completed" as const;
  }
  return unitAttempts.length > 0
    ? ("in_progress" as const)
    : ("not_started" as const);
}

export function getNextCodingTestProblem<T extends { id: string }>(
  problems: readonly T[],
  attempts: ReadonlyMap<string, CodingTestAttemptSummary>,
  now = new Date(),
) {
  return (
    problems.find((problem) =>
      isCodingTestReviewDue(attempts.get(problem.id), now),
    ) ??
    problems.find((problem) => attempts.get(problem.id)?.result !== "solved") ??
    problems[0]
  );
}
