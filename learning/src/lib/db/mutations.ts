import { and, desc, eq, inArray } from "drizzle-orm";

import type { AssignmentSpec, SubmissionInput } from "@learning/lib/content/schemas";
import { assertAssignmentTransition } from "@learning/lib/domain/assignment-status";
import { userFacingError } from "@learning/lib/errors/user-facing-error";
import { getDb } from "./client";
import {
  aiRuns,
  assignmentInstances,
  lessonCheckAttempts,
  lessonProgress,
  submissions,
} from "./schema";

const assignmentStateChangedMessage =
  "과제 상태가 다른 요청에서 변경되었습니다. 새로고침 후 다시 확인해 주세요.";

export async function persistAiAssignmentSuccess(input: {
  runId: string;
  userId: string;
  lessonId: string;
  difficulty: string;
  spec: AssignmentSpec;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
}) {
  return getDb().transaction(async (tx) => {
    const [assignment] = await tx
      .insert(assignmentInstances)
      .values({
        userId: input.userId,
        lessonId: input.lessonId,
        source: "ai",
        difficulty: input.difficulty,
        spec: input.spec,
        status: "in_progress",
      })
      .returning();
    const [run] = await tx
      .update(aiRuns)
      .set({
        status: "succeeded",
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        latencyMs: input.latencyMs,
        responseJson: input.spec,
      })
      .where(
        and(
          eq(aiRuns.id, input.runId),
          eq(aiRuns.userId, input.userId),
          eq(aiRuns.status, "started"),
        ),
      )
      .returning({ id: aiRuns.id });
    if (!run) throw new Error("AI run reservation was not found");
    return assignment;
  });
}

export async function submitAssignmentEvidence(
  userId: string,
  input: SubmissionInput,
) {
  return getDb().transaction(async (tx) => {
    const existingWhere = and(
      eq(submissions.userId, userId),
      eq(submissions.assignmentInstanceId, input.assignmentId),
      eq(submissions.idempotencyKey, input.idempotencyKey),
    );
    const [existing] = await tx
      .select()
      .from(submissions)
      .where(existingWhere)
      .limit(1);
    if (existing) return { submission: existing, duplicate: true };

    const now = new Date();
    const [claimedAssignment] = await tx
      .update(assignmentInstances)
      .set({ status: "submitted", updatedAt: now })
      .where(
        and(
          eq(assignmentInstances.id, input.assignmentId),
          eq(assignmentInstances.userId, userId),
          inArray(assignmentInstances.status, [
            "in_progress",
            "needs_revision",
          ]),
        ),
      )
      .returning({ id: assignmentInstances.id });

    if (!claimedAssignment) {
      const [duplicate] = await tx
        .select()
        .from(submissions)
        .where(existingWhere)
        .limit(1);
      if (duplicate) return { submission: duplicate, duplicate: true };

      const [assignment] = await tx
        .select({ status: assignmentInstances.status })
        .from(assignmentInstances)
        .where(
          and(
            eq(assignmentInstances.id, input.assignmentId),
            eq(assignmentInstances.userId, userId),
          ),
        )
        .limit(1);
      if (!assignment) throw userFacingError("과제를 찾을 수 없습니다.");
      throw userFacingError(
        `현재 과제 상태(${assignment.status})에서는 새 제출을 저장할 수 없습니다.`,
      );
    }

    const [submission] = await tx
      .insert(submissions)
      .values({
        assignmentInstanceId: input.assignmentId,
        userId,
        idempotencyKey: input.idempotencyKey,
        repositoryUrl: input.repositoryUrl || null,
        commitUrl: input.commitUrl || null,
        pullRequestUrl: input.pullRequestUrl || null,
        implementationSummary: input.implementationSummary,
        codeExcerpt: input.codeExcerpt || null,
        testEvidence: input.testEvidence,
        reflection: input.reflection,
        criteriaChecks: input.criteriaChecks,
      })
      .returning();

    return { submission, duplicate: false };
  });
}

export async function requestAssignmentRevision(
  userId: string,
  assignmentId: string,
) {
  const db = getDb();
  const [updated] = await db
    .update(assignmentInstances)
    .set({ status: "needs_revision", updatedAt: new Date() })
    .where(
      and(
        eq(assignmentInstances.id, assignmentId),
        eq(assignmentInstances.userId, userId),
        eq(assignmentInstances.status, "submitted"),
      ),
    )
    .returning();
  if (updated) return updated;

  const [assignment] = await db
    .select({ status: assignmentInstances.status })
    .from(assignmentInstances)
    .where(
      and(
        eq(assignmentInstances.id, assignmentId),
        eq(assignmentInstances.userId, userId),
      ),
    )
    .limit(1);
  if (!assignment) throw userFacingError("과제를 찾을 수 없습니다.");
  assertAssignmentTransition(assignment.status, "needs_revision");
  throw userFacingError(assignmentStateChangedMessage);
}

export async function verifyAssignmentEvidence(
  userId: string,
  assignmentId: string,
) {
  return getDb().transaction(async (tx) => {
    const [assignment] = await tx
      .select()
      .from(assignmentInstances)
      .where(
        and(
          eq(assignmentInstances.id, assignmentId),
          eq(assignmentInstances.userId, userId),
        ),
      )
      .limit(1)
      // Keep revision/resubmission from replacing the evidence being verified.
      .for("update");
    if (!assignment) throw userFacingError("과제를 찾을 수 없습니다.");
    assertAssignmentTransition(assignment.status, "verified");

    const [submission] = await tx
      .select()
      .from(submissions)
      .where(
        and(
          eq(submissions.assignmentInstanceId, assignmentId),
          eq(submissions.userId, userId),
        ),
      )
      .orderBy(desc(submissions.createdAt), desc(submissions.id))
      .limit(1);
    if (!submission) throw userFacingError("검증할 제출이 없습니다.");

    const checked = new Set(submission.criteriaChecks);
    if (
      !assignment.spec.acceptanceCriteria.every((criterion) =>
        checked.has(criterion),
      )
    ) {
      throw userFacingError("모든 합격 기준을 직접 확인해야 합니다.");
    }
    if (
      submission.testEvidence.length < 10 ||
      submission.reflection.length < 20
    ) {
      throw userFacingError("테스트 증거와 회고가 충분하지 않습니다.");
    }

    const [passedAttempt] = await tx
      .select({ id: lessonCheckAttempts.id })
      .from(lessonCheckAttempts)
      .where(
        and(
          eq(lessonCheckAttempts.userId, userId),
          eq(lessonCheckAttempts.lessonId, assignment.lessonId),
          eq(lessonCheckAttempts.passed, true),
        ),
      )
      .limit(1);
    const passedCheck = Boolean(passedAttempt);
    const now = new Date();
    const [verified] = await tx
      .update(assignmentInstances)
      .set({ status: "verified", updatedAt: now })
      .where(
        and(
          eq(assignmentInstances.id, assignmentId),
          eq(assignmentInstances.userId, userId),
          eq(assignmentInstances.status, assignment.status),
        ),
      )
      .returning({ id: assignmentInstances.id });
    if (!verified) throw userFacingError(assignmentStateChangedMessage);

    if (passedCheck) {
      await tx
        .insert(lessonProgress)
        .values({
          userId,
          lessonId: assignment.lessonId,
          status: "completed",
          startedAt: assignment.createdAt,
          completedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [lessonProgress.userId, lessonProgress.lessonId],
          set: { status: "completed", completedAt: now, updatedAt: now },
        });
    }

    return { passedCheck };
  });
}
