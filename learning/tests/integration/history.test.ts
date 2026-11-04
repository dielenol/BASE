// @vitest-environment node

import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getPool } from "@/db/client";
import { tasks, users as lifeUsers } from "@/db/schema";
import { getLearningOverview } from "@/modules/learning/overview";
import { planLearningTask } from "@/modules/learning/planning";
import { getDb } from "@learning/lib/db/client";
import { recordCodingTestAttempt } from "@learning/lib/db/coding-test-mutations";
import { deleteStudySession, getAssignmentHistory, getLanguageStudyRows, getLearningCalendar, getLearningWeeklyReview, getOwnedSubmission, getStudySessionHistory, getSubmissionHistory, saveLearningWeeklyReview, updateStudySession } from "@learning/lib/db/history";
import { ensureUser, getLatestSubmission, getWeeklyStudyMinutes } from "@learning/lib/db/queries";
import { assignmentInstances, codingTestAttempts, studySessions, submissions } from "@learning/lib/db/schema";

const owner = crypto.randomUUID();
const stranger = crypto.randomUUID();

describe("learning record and evidence history", () => {
  beforeAll(async () => {
    await getDb().insert(lifeUsers).values([
      { id: owner, email: `learning-history-${owner}@life-os.test`, timeZone: "America/Los_Angeles" },
      { id: stranger, email: `learning-history-${stranger}@life-os.test` },
    ]);
    await Promise.all([ensureUser(owner), ensureUser(stranger)]);
  });

  afterAll(async () => {
    await getDb().delete(lifeUsers).where(inArray(lifeUsers.id, [owner, stranger]));
    await getPool().end();
  });

  it("uses the same owner week as Today and reads every dated log through pagination", async () => {
    const calendar = await getLearningCalendar(owner, new Date("2026-09-21T00:30:00Z"));
    expect(calendar).toEqual({ timeZone: "America/Los_Angeles", today: "2026-09-20", weekStart: "2026-09-14" });
    await getDb().insert(studySessions).values([
      ...Array.from({ length: 12 }, (_, index) => ({ userId: owner, studiedOn: "2026-09-20", durationMinutes: index + 1, activityType: "theory", note: `기록 ${index}` })),
      { userId: owner, studiedOn: "2026-09-21", durationMinutes: 100, activityType: "practice" },
      { userId: stranger, studiedOn: "2026-09-20", durationMinutes: 600, activityType: "theory" },
    ]);
    const first = await getStudySessionHistory(owner, 1);
    const second = await getStudySessionHistory(owner, 2);
    expect(first).toMatchObject({ total: 13, pageCount: 2, page: 1 });
    expect(second.rows).toHaveLength(3);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(13);
    expect(first.rows[0].studiedOn).toBe("2026-09-21");
    expect((await getStudySessionHistory(owner, 999)).page).toBe(2);
    expect(await getWeeklyStudyMinutes(owner, calendar.weekStart)).toBe(78);
    const overview = await getLearningOverview(owner, calendar.timeZone, new Date("2026-09-21T00:30:00Z"));
    expect(overview.minutes).toBe(78);
    await getDb().delete(studySessions).where(eq(studySessions.userId, owner));
  });

  it("reads only the owner's language-linked study rows", async () => {
    await getDb().insert(studySessions).values([
      { userId: owner, studiedOn: "2026-09-18", durationMinutes: 35, activityType: "theory", lessonId: "language-english-week-1", note: "영어" },
      { userId: owner, studiedOn: "2026-09-19", durationMinutes: 40, activityType: "practice", lessonId: "language-japanese-week-2" },
      { userId: owner, studiedOn: "2026-09-19", durationMinutes: 20, activityType: "practice", lessonId: "history-problem", source: "coding_test" },
      { userId: owner, studiedOn: "2026-09-19", durationMinutes: 15, activityType: "review" },
      { userId: stranger, studiedOn: "2026-09-19", durationMinutes: 60, activityType: "theory", lessonId: "language-english-week-1" },
    ]);
    const rows = await getLanguageStudyRows(owner);
    expect(rows.map((row) => row.lessonId).sort()).toEqual(["language-english-week-1", "language-japanese-week-2"]);
    expect(rows.every((row) => row.createdAt instanceof Date && typeof row.studiedOn === "string" && typeof row.durationMinutes === "number")).toBe(true);
    expect(await getLanguageStudyRows(stranger)).toHaveLength(1);
    await getDb().delete(studySessions).where(inArray(studySessions.userId, [owner, stranger]));
  });

  it("keeps automatic source and original coding evidence when correcting or deleting a log, rejects foreign and stale mutations", async () => {
    const recorded = await recordCodingTestAttempt({
      userId: owner,
      unitId: "history-unit",
      studiedOn: "2026-09-20",
      attempt: { problemId: "history-problem", idempotencyKey: crypto.randomUUID(), result: "solved", language: "typescript", durationMinutes: 40, solutionUrl: "", approach: "경계값을 먼저 분리하고 반복문으로 확인했습니다.", timeComplexity: "O(n)", spaceComplexity: "O(1)", testEvidence: "빈 배열과 최댓값 입력의 실제 결과를 확인했습니다.", reflection: "첫 시도의 경계값 오류를 고치고 같은 조건을 다시 검증했습니다." },
    });
    const [session] = (await getStudySessionHistory(owner)).rows;
    expect(session.source).toBe("coding_test");
    const identity = { sessionId: session.id, baseUpdatedAt: session.updatedAt.toISOString() };
    const change = { studiedOn: "2026-09-19", durationMinutes: 25, activityType: "practice" as const, note: "중복 휴식 시간을 제외했습니다." };
    await expect(updateStudySession(stranger, identity, change)).rejects.toThrow("기록이 변경");
    await updateStudySession(owner, identity, change);
    await expect(updateStudySession(owner, identity, change)).rejects.toThrow("기록이 변경");
    await expect(deleteStudySession(owner, identity)).rejects.toThrow("기록이 변경");
    const [updated] = (await getStudySessionHistory(owner)).rows;
    expect(updated).toMatchObject({ studiedOn: "2026-09-19", durationMinutes: 25, source: "coding_test" });
    const freshIdentity = { sessionId: updated.id, baseUpdatedAt: updated.updatedAt.toISOString() };
    await expect(deleteStudySession(stranger, freshIdentity)).rejects.toThrow("기록이 변경");
    await deleteStudySession(owner, freshIdentity);
    expect((await getStudySessionHistory(owner)).total).toBe(0);
    const [attempt] = await getDb().select().from(codingTestAttempts).where(eq(codingTestAttempts.id, recorded.attempt.id));
    expect(attempt.durationMinutes).toBe(40);
  });

  it("preserves and revises a selected past week without overwriting a newer concurrent review", async () => {
    const input = { weekStart: "2026-08-31", wins: "학습 회고의 날짜와 증거를 기록해 다음 검증에서 참고합니다.", blockers: "입력한 기록의 기준 날짜가 서로 달라 확인이 필요했습니다.", nextPlan: "다음 주에는 실제 날짜별 집계와 변경 충돌을 다시 검증합니다.", energyScore: 3 };
    await saveLearningWeeklyReview(owner, input);
    expect(await getLearningWeeklyReview(stranger, input.weekStart)).toBeUndefined();
    const saved = (await getLearningWeeklyReview(owner, input.weekStart))!;
    const revision = { ...input, energyScore: 4, baseUpdatedAt: saved.updatedAt.toISOString() };
    await saveLearningWeeklyReview(owner, revision);
    await expect(saveLearningWeeklyReview(owner, revision)).rejects.toThrow("다른 곳에서 회고");
    await expect(saveLearningWeeklyReview(owner, input)).rejects.toThrow("다른 곳에서 회고");
    expect((await getLearningWeeklyReview(owner, input.weekStart))?.energyScore).toBe(4);
  });

  it("reuses a legacy lesson plan and gives both directions an addressable destination", async () => {
    const lesson = { title: "시맨틱 HTML", slug: "semantic-html" };
    const legacyNotes = `학습 수업: ${lesson.title}\n/learning/learn/${lesson.slug}\n\n할 일 완료는 공부 시간을 확보하고 수행했다는 기록입니다. 수업 확인·과제 검증과 실제 공부 시간은 학습 화면에서 기록하세요.`;
    const [existing] = await getDb().insert(tasks).values({ userId: owner, title: "시맨틱 HTML 학습", plannedOn: "2026-09-22", status: "active", notes: legacyNotes }).returning();
    const input = { lessonSlug: lesson.slug, plannedOn: "2026-09-22", durationMinutes: 40 };
    const result = await planLearningTask(owner, input, lesson, "2026-09-22");
    expect(result).toEqual({ taskId: existing.id, reused: true });
    const [updated] = await getDb().select().from(tasks).where(eq(tasks.id, existing.id));
    expect(updated.notes).toContain("[수업 열기](/learning/learn/semantic-html)");
    expect(await planLearningTask(owner, input, lesson, "2026-09-22")).toEqual(result);
    expect((await planLearningTask(stranger, input, lesson, "2026-09-22")).taskId).not.toBe(existing.id);
  });

  it("filters and paginates assignments and scopes historical submissions to both owner and assignment", async () => {
    const spec = { title: "이력 확인 과제", brief: "검증 가능한 제출 기록을 보관합니다.", objectives: ["기록 확인"], constraints: ["원본 보존"], acceptanceCriteria: ["조회 가능"], testPlan: ["목록 확인"], reflectionQuestions: ["무엇을 바꿨는가?"], estimatedMinutes: 30 };
    const assignments = await getDb().insert(assignmentInstances).values(Array.from({ length: 12 }, (_, index) => ({ userId: owner, lessonId: "history-lesson", source: "template" as const, difficulty: "standard", spec, status: index < 11 ? "needs_revision" as const : "verified" as const }))).returning();
    await getDb().insert(assignmentInstances).values({ userId: stranger, lessonId: "history-lesson", source: "template", difficulty: "standard", spec, status: "needs_revision" });
    expect(await getAssignmentHistory(owner, { status: "needs_revision", page: 2 })).toMatchObject({ total: 11, page: 2, pageCount: 2 });
    const historical = await getDb().insert(submissions).values(Array.from({ length: 12 }, (_, index) => ({ userId: owner, assignmentInstanceId: assignments[0].id, implementationSummary: `구현 버전 ${index}`, testEvidence: `테스트 결과 ${index}`, reflection: `회고 ${index}`, criteriaChecks: ["조회 가능"], createdAt: new Date(Date.UTC(2026, 8, index + 1)) }))).returning();
    const first = await getSubmissionHistory(owner, assignments[0].id);
    const last = await getSubmissionHistory(owner, assignments[0].id, 2);
    expect(first).toMatchObject({ total: 12, pageCount: 2 });
    expect(last.rows).toHaveLength(2);
    expect(first.rows[0].implementationSummary).toBe("구현 버전 11");
    expect(await getOwnedSubmission(stranger, assignments[0].id, historical[0].id)).toBeUndefined();
    expect(await getOwnedSubmission(owner, assignments[1].id, historical[0].id)).toBeUndefined();
    expect((await getOwnedSubmission(owner, assignments[0].id, historical[0].id))?.implementationSummary).toBe("구현 버전 0");

    const tied = await getDb().insert(submissions).values(Array.from({ length: 2 }, () => ({ userId: owner, assignmentInstanceId: assignments[1].id, implementationSummary: "동시 제출", testEvidence: "정렬 검증", reflection: "동일 시각에는 ID로 순서를 고정합니다.", criteriaChecks: [], createdAt: new Date("2026-09-22T00:00:00Z") }))).returning();
    const expectedLatestId = tied.map((row) => row.id).sort().at(-1);
    expect((await getLatestSubmission(owner, assignments[1].id))?.id).toBe(expectedLatestId);
    expect((await getSubmissionHistory(owner, assignments[1].id)).rows[0].id).toBe(expectedLatestId);
  });
});
