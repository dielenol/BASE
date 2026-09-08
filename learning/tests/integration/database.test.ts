// @vitest-environment node

import { and, count, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getDb } from "@learning/lib/db/client";
import { getPool } from "@/db/client";
import { users as lifeUsers } from "@/db/schema";
import { recordCodingTestAttempt } from "@learning/lib/db/coding-test-mutations";
import {
  activateCurriculumCondition,
  deactivateCurriculumCondition,
  deleteOwnedCompetencyEvidence,
  insertConditionalCompetencyEvidenceAttempt,
  insertCompetencyEvidenceAttempt,
  type NewCompetencyEvidenceAttempt,
  updatePrimaryCurriculum,
} from "@learning/lib/db/curriculum-mutations";
import { getActiveCurriculumConditionRequirementIds } from "@learning/lib/db/curriculum-queries";
import {
  persistAiAssignmentSuccess,
  requestAssignmentRevision,
  submitAssignmentEvidence,
  verifyAssignmentEvidence,
} from "@learning/lib/db/mutations";
import {
  ensureUser,
  getLatestCodingTestAttempts,
  getLessonProgress,
  reserveAiRun,
  getUserSettings,
} from "@learning/lib/db/queries";
import {
  aiRuns,
  assignmentInstances,
  codingTestAttempts,
  competencyEvidence,
  curriculumConditionActivations,
  lessonProgress,
  submissions,
  studySessions,
  users,
} from "@learning/lib/db/schema";

import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

const integrationUserId = crypto.randomUUID();
const quotaUserId = crypto.randomUUID();
const transitionUserId = crypto.randomUUID();
const codingTestUserId = crypto.randomUUID();
const curriculumUserId = crypto.randomUUID();
const otherCurriculumUserId = crypto.randomUUID();
const databaseConfigured = Boolean(process.env.DATABASE_URL);
if (process.env.DATABASE_URL) {
  process.env.DATABASE_URL = requireLocalTestDatabaseUrl(process.env.DATABASE_URL);
}

describe.skipIf(!databaseConfigured)("PostgreSQL persistence", () => {
  beforeAll(async () => {
    await getDb()
      .insert(lifeUsers)
      .values(
        [
          integrationUserId,
          quotaUserId,
          transitionUserId,
          codingTestUserId,
          curriculumUserId,
          otherCurriculumUserId,
        ].map((id) => ({ id, email: `learning-${id}@life-os.test` })),
      );
    await getDb()
      .delete(users)
      .where(
        inArray(users.id, [
          integrationUserId,
          quotaUserId,
          transitionUserId,
          codingTestUserId,
          curriculumUserId,
          otherCurriculumUserId,
        ]),
      );
  });

  afterAll(async () => {
    try {
      await getDb()
        .delete(lifeUsers)
        .where(
          inArray(lifeUsers.id, [
            integrationUserId,
            quotaUserId,
            transitionUserId,
            codingTestUserId,
            curriculumUserId,
            otherCurriculumUserId,
          ]),
        );
    } finally {
      await getPool().end();
    }
  });

  it("persists owner settings and idempotent lesson progress", async () => {
    await ensureUser(integrationUserId);
    await getDb()
      .insert(lessonProgress)
      .values({
        userId: integrationUserId,
        lessonId: "lesson-integration-check",
        status: "in_progress",
      })
      .onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: { status: "completed", completedAt: new Date() },
      });
    await getDb()
      .insert(lessonProgress)
      .values({
        userId: integrationUserId,
        lessonId: "lesson-integration-check",
        status: "completed",
      })
      .onConflictDoUpdate({
        target: [lessonProgress.userId, lessonProgress.lessonId],
        set: { status: "completed", completedAt: new Date() },
      });

    const [user, progress] = await Promise.all([
      getUserSettings(integrationUserId),
      getLessonProgress(integrationUserId, "lesson-integration-check"),
    ]);
    expect(user?.id).toBe(integrationUserId);
    expect(progress?.status).toBe("completed");
  });

  it("deduplicates the same submission request atomically", async () => {
    await ensureUser(integrationUserId);
    const [assignment] = await getDb()
      .insert(assignmentInstances)
      .values({
        userId: integrationUserId,
        lessonId: "lesson-submission-idempotency",
        source: "ai",
        difficulty: "standard",
        status: "in_progress",
        spec: {
          title: "멱등 제출 통합 테스트",
          objectives: ["중복 요청을 막는다", "상태를 원자적으로 변경한다"],
          brief: "같은 제출 요청이 동시에 도착해도 하나의 증거만 저장되는지 검증합니다.",
          constraints: ["조건부 상태 전이를 사용한다"],
          acceptanceCriteria: ["제출은 한 건이다", "상태는 submitted다"],
          testPlan: ["동일한 요청을 동시에 두 번 전송한다"],
          reflectionQuestions: ["멱등성 키만으로 충분하지 않은 경우는 언제인가?"],
          estimatedMinutes: 30,
        },
      })
      .returning();
    const idempotencyKey = crypto.randomUUID();
    const input = {
      assignmentId: assignment!.id,
      idempotencyKey,
      repositoryUrl: "https://github.com/example/learning-os",
      commitUrl: "",
      pullRequestUrl: "",
      implementationSummary: "조건부 상태 갱신과 요청 키 제약을 함께 사용해 중복을 방지했습니다.",
      codeExcerpt: "",
      testEvidence: "동일 요청 두 건을 병렬 실행해 한 행만 생성됨을 확인했습니다.",
      reflection: "상태 선점과 unique 제약이 서로 다른 경쟁 조건을 막는다는 점을 확인했습니다.",
      criteriaChecks: ["제출은 한 건이다", "상태는 submitted다"],
    };

    const results = await Promise.all([
      submitAssignmentEvidence(integrationUserId, input),
      submitAssignmentEvidence(integrationUserId, input),
    ]);
    const [submissionCount] = await getDb()
      .select({ value: count() })
      .from(submissions)
      .where(
        and(
          eq(submissions.userId, integrationUserId),
          eq(submissions.assignmentInstanceId, assignment!.id),
        ),
      );

    expect(submissionCount?.value).toBe(1);
    expect(results.filter((result) => result.duplicate)).toHaveLength(1);
  });

  it("allows only one of two different concurrent submission requests", async () => {
    const [assignment] = await getDb()
      .insert(assignmentInstances)
      .values({
        userId: integrationUserId,
        lessonId: "lesson-submission-concurrency",
        source: "ai",
        difficulty: "standard",
        status: "in_progress",
        spec: {
          title: "동시 제출 통합 테스트",
          objectives: ["경쟁 조건을 찾는다", "한 요청만 선점한다"],
          brief: "서로 다른 두 제출 요청 중 하나만 상태 전이에 성공하도록 검증합니다.",
          constraints: ["현재 상태를 UPDATE 조건에 포함한다"],
          acceptanceCriteria: ["하나만 성공한다", "증거는 한 건이다"],
          testPlan: ["서로 다른 키로 동시에 제출한다"],
          reflectionQuestions: ["조회 후 수정 패턴이 왜 위험한가?"],
          estimatedMinutes: 30,
        },
      })
      .returning();
    const baseInput = {
      assignmentId: assignment!.id,
      repositoryUrl: "",
      commitUrl: "",
      pullRequestUrl: "",
      implementationSummary:
        "서로 다른 요청이 같은 과제 상태를 동시에 선점하는 상황을 재현했습니다.",
      codeExcerpt: "",
      testEvidence: "Promise.allSettled 결과에서 한 요청만 성공하는 것을 확인했습니다.",
      reflection: "트랜잭션 내부의 조건부 UPDATE가 경쟁 요청을 직렬화한다는 점을 배웠습니다.",
      criteriaChecks: ["하나만 성공한다", "증거는 한 건이다"],
    };

    const results = await Promise.allSettled([
      submitAssignmentEvidence(integrationUserId, {
        ...baseInput,
        idempotencyKey: crypto.randomUUID(),
      }),
      submitAssignmentEvidence(integrationUserId, {
        ...baseInput,
        idempotencyKey: crypto.randomUUID(),
      }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  });

  it("persists an AI assignment and run completion atomically", async () => {
    const [run] = await getDb()
      .insert(aiRuns)
      .values({
        userId: integrationUserId,
        purpose: "assignment",
        modelId: "test/model",
        promptVersion: "test-v1",
        status: "started",
        latencyMs: 0,
      })
      .returning();
    const spec = {
      title: "AI 원자 저장 통합 테스트",
      objectives: ["과제를 저장한다", "run을 완료한다"],
      brief: "AI 과제와 실행 기록이 하나의 트랜잭션으로 저장되는지 검증합니다.",
      constraints: ["두 변경을 같은 트랜잭션에서 실행한다"],
      acceptanceCriteria: ["과제가 존재한다", "run이 succeeded다"],
      testPlan: ["잘못된 run ID에서는 과제가 rollback되는지 확인한다"],
      reflectionQuestions: ["관측 기록도 업무 트랜잭션에 포함한 이유는 무엇인가?"],
      estimatedMinutes: 30,
    };

    const assignment = await persistAiAssignmentSuccess({
      runId: run!.id,
      userId: integrationUserId,
      lessonId: "lesson-ai-atomic-success",
      difficulty: "standard",
      spec,
      latencyMs: 10,
    });
    const [completedRun] = await getDb()
      .select({ status: aiRuns.status })
      .from(aiRuns)
      .where(eq(aiRuns.id, run!.id));
    expect(assignment?.lessonId).toBe("lesson-ai-atomic-success");
    expect(completedRun?.status).toBe("succeeded");

    await expect(
      persistAiAssignmentSuccess({
        runId: crypto.randomUUID(),
        userId: integrationUserId,
        lessonId: "lesson-ai-atomic-rollback",
        difficulty: "standard",
        spec,
        latencyMs: 10,
      }),
    ).rejects.toThrow("reservation");
    const [rolledBack] = await getDb()
      .select({ value: count() })
      .from(assignmentInstances)
      .where(
        and(
          eq(assignmentInstances.userId, integrationUserId),
          eq(assignmentInstances.lessonId, "lesson-ai-atomic-rollback"),
        ),
      );
    expect(rolledBack?.value).toBe(0);
  });

  it("reserves a daily AI quota atomically across concurrent requests", async () => {
    await ensureUser(quotaUserId);
    const reservations = await Promise.all([
      reserveAiRun({
        userId: quotaUserId,
        purpose: "hint",
        modelId: "test/model",
        promptVersion: "test-v1",
        limit: 1,
      }),
      reserveAiRun({
        userId: quotaUserId,
        purpose: "feedback",
        modelId: "test/model",
        promptVersion: "test-v1",
        limit: 1,
      }),
    ]);
    expect(reservations.filter(Boolean)).toHaveLength(1);
    const [runCount] = await getDb()
      .select({ value: count() })
      .from(aiRuns)
      .where(eq(aiRuns.userId, quotaUserId));
    expect(runCount?.value).toBe(1);
  });

  it("allows only one competing review transition from submitted", async () => {
    await ensureUser(transitionUserId);
    const acceptanceCriteria = ["기준을 모두 확인한다", "테스트 증거를 남긴다"];
    const [assignment] = await getDb()
      .insert(assignmentInstances)
      .values({
        userId: transitionUserId,
        lessonId: "lesson-competing-review-transition",
        source: "ai",
        difficulty: "standard",
        status: "submitted",
        spec: {
          title: "검토 상태 경쟁 조건 통합 테스트",
          objectives: ["전이를 원자화한다", "완료 상태를 보호한다"],
          brief: "수정 요청과 사람 검증이 동시에 도착해도 한 상태 전이만 반영되는지 확인합니다.",
          constraints: ["현재 상태를 UPDATE 조건에 포함한다"],
          acceptanceCriteria,
          testPlan: ["두 Server Action을 동시에 실행한다"],
          reflectionQuestions: ["조회 후 수정이 왜 경쟁 조건을 만드는가?"],
          estimatedMinutes: 30,
        },
      })
      .returning();
    await getDb().insert(submissions).values({
      assignmentInstanceId: assignment!.id,
      userId: transitionUserId,
      implementationSummary:
        "조건부 UPDATE를 사용해 제출 이후의 상충하는 검토 상태를 보호했습니다.",
      testEvidence: "수정 요청과 검증 요청을 병렬 실행해 한 전이만 성공함을 확인했습니다.",
      reflection:
        "조회 시점과 변경 시점 사이에 상태가 달라질 수 있으므로 쓰기 조건에서 다시 검증해야 합니다.",
      criteriaChecks: acceptanceCriteria,
    });
    const results = await Promise.allSettled([
      requestAssignmentRevision(transitionUserId, assignment!.id),
      verifyAssignmentEvidence(transitionUserId, assignment!.id),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const [stored] = await getDb()
      .select({ status: assignmentInstances.status })
      .from(assignmentInstances)
      .where(eq(assignmentInstances.id, assignment!.id));
    expect(["needs_revision", "verified"]).toContain(stored?.status);
  });

  it("stores coding-test evidence, review progression, and study time atomically", async () => {
    await ensureUser(codingTestUserId);
    const attempt = {
      problemId: "coding-problem-integration",
      idempotencyKey: "0ec3c778-dbbb-4e87-84a6-0627d891eff7",
      result: "solved" as const,
      language: "typescript" as const,
      durationMinutes: 35,
      solutionUrl: "https://github.com/example/coding-test-solution",
      approach: "입력을 한 번 순회하면서 현재 최선 상태와 동률 조건을 함께 갱신했습니다.",
      timeComplexity: "O(n)",
      spaceComplexity: "O(1)",
      testEvidence: "빈 입력, 일반 입력, 동률 입력을 단위 테스트로 실행해 모두 통과했습니다.",
      reflection: "동률 규칙을 처음에 불변식으로 적으면 구현 중 조건 누락을 줄일 수 있습니다.",
    };

    const duplicateResults = await Promise.all([
      recordCodingTestAttempt({
        userId: codingTestUserId,
        unitId: "coding-unit-integration",
        studiedOn: "2026-08-11",
        attempt,
      }),
      recordCodingTestAttempt({
        userId: codingTestUserId,
        unitId: "coding-unit-integration",
        studiedOn: "2026-08-11",
        attempt,
      }),
    ]);
    const second = await recordCodingTestAttempt({
      userId: codingTestUserId,
      unitId: "coding-unit-integration",
      studiedOn: "2026-08-11",
      attempt: {
        ...attempt,
        idempotencyKey: "fd126fec-4061-462f-9b0b-596cf55e8b37",
      },
    });
    const [attemptCount, sessionCount, latest] = await Promise.all([
      getDb()
        .select({ value: count() })
        .from(codingTestAttempts)
        .where(eq(codingTestAttempts.userId, codingTestUserId)),
      getDb()
        .select({ value: count() })
        .from(studySessions)
        .where(eq(studySessions.userId, codingTestUserId)),
      getLatestCodingTestAttempts(codingTestUserId, [attempt.problemId]),
    ]);

    expect(duplicateResults.filter((result) => result.duplicate)).toHaveLength(1);
    expect(duplicateResults[0].attempt?.reviewStage).toBe(0);
    expect(second.attempt?.reviewStage).toBe(1);
    expect(attemptCount[0]?.value).toBe(2);
    expect(sessionCount[0]?.value).toBe(2);
    expect(latest).toHaveLength(1);
    expect(latest[0]?.result).toBe("solved");
  });

  it("persists primary curriculum and deduplicates identical evidence attempts", async () => {
    await ensureUser(curriculumUserId);
    await updatePrimaryCurriculum(curriculumUserId, "fullstack-ax");

    const attempt = {
      userId: curriculumUserId,
      competencyId: "competency-integration-evidence",
      criteriaVersion: 1,
      demonstratedDepth: 3,
      status: "self_verified" as const,
      evidenceSummary: "동일한 자기검증 시도가 경쟁 요청에서도 한 번만 저장되는지 확인했습니다.",
      evidenceUrl: null,
      evidenceFingerprint: "a".repeat(64),
    };
    const results = await Promise.all([
      insertCompetencyEvidenceAttempt(attempt),
      insertCompetencyEvidenceAttempt(attempt),
    ]);
    const [settings, rows] = await Promise.all([
      getUserSettings(curriculumUserId),
      getDb()
        .select()
        .from(competencyEvidence)
        .where(eq(competencyEvidence.userId, curriculumUserId)),
    ]);

    expect(settings?.primaryCurriculumId).toBe("fullstack-ax");
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(rows).toHaveLength(1);
  });

  it("does not let one owner delete another owner's competency evidence", async () => {
    await ensureUser(otherCurriculumUserId);
    const inserted = await insertCompetencyEvidenceAttempt({
      userId: otherCurriculumUserId,
      competencyId: "competency-owner-boundary",
      criteriaVersion: 1,
      demonstratedDepth: 2,
      status: "submitted",
      evidenceSummary: "다른 사용자의 증거 행을 현재 사용자가 삭제할 수 없는지 확인합니다.",
      evidenceUrl: null,
      evidenceFingerprint: "b".repeat(64),
    });

    expect(inserted).toBeDefined();
    expect(await deleteOwnedCompetencyEvidence(curriculumUserId, inserted!.id)).toBeUndefined();
    expect(await deleteOwnedCompetencyEvidence(otherCurriculumUserId, inserted!.id)).toEqual({
      id: inserted!.id,
    });
  });

  it("activates conditional requirements idempotently and deactivates only the owner row", async () => {
    await Promise.all([ensureUser(curriculumUserId), ensureUser(otherCurriculumUserId)]);
    const curriculumId = "frontend-career" as const;
    const requirementId = "requirement-fe-offer-reference";

    const activationResults = await Promise.all([
      activateCurriculumCondition(curriculumUserId, curriculumId, requirementId),
      activateCurriculumCondition(curriculumUserId, curriculumId, requirementId),
    ]);
    const [activeRequirementIds, otherOwnerRequirementIds, activationRows] = await Promise.all([
      getActiveCurriculumConditionRequirementIds(curriculumUserId, curriculumId),
      getActiveCurriculumConditionRequirementIds(otherCurriculumUserId, curriculumId),
      getDb()
        .select({ value: count() })
        .from(curriculumConditionActivations)
        .where(
          and(
            eq(curriculumConditionActivations.userId, curriculumUserId),
            eq(curriculumConditionActivations.curriculumId, curriculumId),
            eq(curriculumConditionActivations.requirementId, requirementId),
          ),
        ),
    ]);

    expect(activationResults.filter(Boolean)).toHaveLength(1);
    expect(activeRequirementIds).toEqual([requirementId]);
    expect(otherOwnerRequirementIds).toEqual([]);
    expect(activationRows[0]?.value).toBe(1);

    const conditionalEvidenceAttempt: NewCompetencyEvidenceAttempt = {
      userId: curriculumUserId,
      competencyId: "competency-offer-reference",
      criteriaVersion: 1,
      demonstratedDepth: 3,
      status: "self_verified",
      evidenceSummary:
        "조건부 항목을 해제해도 이미 저장한 지원 판단 증거가 유지되는지 확인했습니다.",
      evidenceUrl: null,
      evidenceFingerprint: "c".repeat(64),
    };
    const evidence = await insertConditionalCompetencyEvidenceAttempt(conditionalEvidenceAttempt, {
      curriculumId,
      requirementId,
    });
    expect(evidence.status).toBe("inserted");
    expect(
      await insertConditionalCompetencyEvidenceAttempt(conditionalEvidenceAttempt, {
        curriculumId,
        requirementId,
      }),
    ).toEqual({ status: "duplicate" });
    if (evidence.status !== "inserted") {
      throw new Error("조건부 증거 fixture 저장에 실패했습니다.");
    }

    expect(
      await deactivateCurriculumCondition(otherCurriculumUserId, curriculumId, requirementId),
    ).toBeUndefined();
    expect(
      await getActiveCurriculumConditionRequirementIds(curriculumUserId, curriculumId),
    ).toEqual([requirementId]);

    expect(
      await deactivateCurriculumCondition(curriculumUserId, curriculumId, requirementId),
    ).toBeDefined();
    const [remainingActivations, preservedEvidence] = await Promise.all([
      getActiveCurriculumConditionRequirementIds(curriculumUserId, curriculumId),
      getDb()
        .select({ id: competencyEvidence.id })
        .from(competencyEvidence)
        .where(eq(competencyEvidence.id, evidence.id)),
    ]);

    expect(remainingActivations).toEqual([]);
    expect(preservedEvidence).toEqual([{ id: evidence.id }]);

    const inactiveAttempt = {
      ...conditionalEvidenceAttempt,
      evidenceSummary:
        "해제된 조건부 항목에는 새로운 증거가 저장되지 않는지 원자적으로 확인했습니다.",
      evidenceFingerprint: "d".repeat(64),
    };
    expect(
      await insertConditionalCompetencyEvidenceAttempt(inactiveAttempt, {
        curriculumId,
        requirementId,
      }),
    ).toEqual({ status: "inactive" });
    const inactiveEvidenceRows = await getDb()
      .select({ value: count() })
      .from(competencyEvidence)
      .where(
        and(
          eq(competencyEvidence.userId, curriculumUserId),
          eq(competencyEvidence.evidenceFingerprint, inactiveAttempt.evidenceFingerprint),
        ),
      );
    expect(inactiveEvidenceRows[0]?.value).toBe(0);
  });
});
