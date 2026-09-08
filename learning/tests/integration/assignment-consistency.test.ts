// @vitest-environment node

import { eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { SubmissionInput } from "@learning/lib/content/schemas";
import { getDb } from "@learning/lib/db/client";
import { getPool } from "@/db/client";
import { users as lifeUsers } from "@/db/schema";
import {
  requestAssignmentRevision,
  submitAssignmentEvidence,
  verifyAssignmentEvidence,
} from "@learning/lib/db/mutations";
import {
  assignmentInstances,
  lessonCheckAttempts,
  lessonProgress,
  submissions,
  users,
} from "@learning/lib/db/schema";

import { requireLocalTestDatabaseUrl } from "../helpers/local-database";

const ownerId = crypto.randomUUID();
const databaseUrl = process.env.DATABASE_URL
  ? requireLocalTestDatabaseUrl(process.env.DATABASE_URL)
  : undefined;
if (databaseUrl) {
  const isolatedUrl = new URL(databaseUrl);
  isolatedUrl.searchParams.set("application_name", ownerId);
  process.env.DATABASE_URL = isolatedUrl.toString();
}

const acceptanceCriteria = ["이전 증거로 새 제출을 검증하지 않는다"];

async function createSubmittedAssignment() {
  const [assignment] = await getDb()
    .insert(assignmentInstances)
    .values({
      userId: ownerId,
      lessonId: `lesson-consistency-${crypto.randomUUID()}`,
      source: "ai",
      difficulty: "standard",
      status: "in_progress",
      spec: {
        title: "제출 증거 일관성",
        objectives: ["검증 중 제출을 보호한다"],
        brief: "수정 요청과 재제출이 검증 중간에 끼어들지 못하도록 확인합니다.",
        constraints: ["같은 과제의 상태 변경을 직렬화한다"],
        acceptanceCriteria,
        testPlan: ["검증 읽기를 멈춘 동안 수정 요청의 잠금을 관측한다"],
        reflectionQuestions: ["상태가 되돌아온 경우도 안전한가?"],
        estimatedMinutes: 30,
      },
    })
    .returning();
  const input: SubmissionInput = {
    assignmentId: assignment!.id,
    idempotencyKey: crypto.randomUUID(),
    repositoryUrl: "",
    commitUrl: "",
    pullRequestUrl: "",
    implementationSummary: "검증과 수정 요청의 데이터베이스 잠금을 확인했습니다.",
    codeExcerpt: "",
    testEvidence: "실제 PostgreSQL의 대기 관계를 관측했습니다.",
    reflection: "같은 상태로 돌아오더라도 제출 증거가 바뀔 수 있으므로 과제 행을 보호해야 합니다.",
    criteriaChecks: acceptanceCriteria,
  };
  const { submission } = await submitAssignmentEvidence(ownerId, input);
  // Give the resubmission a strictly later timestamp, independent of clock resolution.
  await getDb()
    .update(submissions)
    .set({ createdAt: new Date(0) })
    .where(eq(submissions.id, submission!.id));
  await getDb().insert(lessonCheckAttempts).values({
    userId: ownerId,
    lessonId: assignment!.lessonId,
    answers: {},
    score: 100,
    passed: true,
  });
  return { assignment: assignment!, input, submission: submission! };
}

async function waitForBlockedQuery(observer: Client, blockerPid: number, queryPattern: string) {
  let blockedPid: number | undefined;
  await expect
    .poll(
      async () => {
        const {
          rows: [blocked],
        } = await observer.query<{ pid: number }>(
          `
          select pid from pg_stat_activity
          where datname = current_database()
            and application_name = $1
            and wait_event_type = 'Lock'
            and $2 = any(pg_blocking_pids(pid))
            and query like $3
        `,
          [ownerId, blockerPid, queryPattern],
        );
        blockedPid = blocked?.pid;
        return blockedPid;
      },
      { timeout: 5_000, interval: 20 },
    )
    .toBeDefined();
  return blockedPid!;
}

describe.skipIf(!databaseUrl)("assignment verification consistency", () => {
  let barrier: Client;
  let observer: Client;

  beforeAll(async () => {
    barrier = new Client({ connectionString: databaseUrl! });
    observer = new Client({ connectionString: databaseUrl! });
    await Promise.all([barrier.connect(), observer.connect()]);
    await getDb()
      .insert(lifeUsers)
      .values({ id: ownerId, email: `learning-${ownerId}@life-os.test` });
    await getDb().insert(users).values({ id: ownerId });
  });

  afterAll(async () => {
    try {
      await getDb().delete(lifeUsers).where(eq(lifeUsers.id, ownerId));
    } finally {
      await Promise.all([getPool().end(), barrier?.end(), observer?.end()]);
    }
  });

  it("holds the assignment lock while reading evidence so revision and resubmission cannot overtake verification", async () => {
    const { assignment, input, submission } = await createSubmittedAssignment();
    const connection = barrier;
    let outcomes: Promise<PromiseSettledResult<unknown>[]> | undefined;

    try {
      await connection.query("begin");
      await connection.query("lock table learning_lesson_check_attempts in access exclusive mode");
      const {
        rows: [blocker],
      } = await connection.query<{ pid: number }>("select pg_backend_pid() as pid");
      const verification = verifyAssignmentEvidence(ownerId, assignment.id);
      // Handle rejections immediately; await the outcome after releasing the barrier.
      outcomes = Promise.allSettled([verification]);
      // This read happens after the verifier has read the original submission.
      // Waiting for the database lock, rather than a delay, fixes the interleaving.
      const verificationPid = await waitForBlockedQuery(
        observer,
        blocker!.pid,
        'select%from "learning_lesson_check_attempts"%',
      );

      const revisionAndResubmission = requestAssignmentRevision(ownerId, assignment.id).then(() =>
        submitAssignmentEvidence(ownerId, {
          ...input,
          idempotencyKey: crypto.randomUUID(),
          criteriaChecks: [],
        }),
      );
      outcomes = Promise.allSettled([verification, revisionAndResubmission]);
      // Without the assignment row lock this chain completes while verification
      // is paused, restoring submitted with incomplete, unverified evidence.
      await waitForBlockedQuery(
        observer,
        verificationPid,
        'update "learning_assignment_instances"%',
      );
    } finally {
      await connection.query("rollback");
      await outcomes;
    }

    const results = await outcomes!;
    expect(results[0]).toMatchObject({
      status: "fulfilled",
      value: { passedCheck: true },
    });
    expect(results[1]).toMatchObject({ status: "rejected" });
    const [stored] = await getDb()
      .select({ status: assignmentInstances.status })
      .from(assignmentInstances)
      .where(eq(assignmentInstances.id, assignment.id));
    const storedSubmissions = await getDb()
      .select({ id: submissions.id })
      .from(submissions)
      .where(eq(submissions.assignmentInstanceId, assignment.id));
    expect(stored?.status).toBe("verified");
    expect(storedSubmissions).toEqual([{ id: submission.id }]);
  }, 15_000);

  it("rejects incomplete replacement evidence after a revision and resubmission", async () => {
    const { assignment, input } = await createSubmittedAssignment();
    await requestAssignmentRevision(ownerId, assignment.id);
    await submitAssignmentEvidence(ownerId, {
      ...input,
      idempotencyKey: crypto.randomUUID(),
      criteriaChecks: [],
    });

    await expect(verifyAssignmentEvidence(ownerId, assignment.id)).rejects.toThrow(
      "모든 합격 기준을 직접 확인해야 합니다.",
    );
    const [stored] = await getDb()
      .select({ status: assignmentInstances.status })
      .from(assignmentInstances)
      .where(eq(assignmentInstances.id, assignment.id));
    const progress = await getDb()
      .select()
      .from(lessonProgress)
      .where(eq(lessonProgress.lessonId, assignment.lessonId));
    expect(stored?.status).toBe("submitted");
    expect(progress).toEqual([]);
  });
});
