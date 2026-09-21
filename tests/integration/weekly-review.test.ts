import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import {
  creditCards,
  ledgerEntries,
  projects,
  tasks,
  timeBlocks,
  users,
  weeklyReviews,
} from "@/db/schema";
import {
  completeWeeklyReview,
  deleteWeeklyReviewDraft,
  getWeeklyReviewPageState,
  getWeeklyReviewPreview,
  saveWeeklyReviewDraft,
  updateCompletedWeeklyReview,
} from "@/modules/reviews/repository";
import type { WeeklyReviewSnapshotV1 } from "@/modules/reviews/types";

afterAll(async () => {
  await getPool().end();
});

describe("weekly review persistence", () => {
  it("creates, restores, isolates, revision-checks, and discards one active draft", async () => {
    const [owner, stranger] = await createUsers();
    const now = new Date("2026-08-26T03:00:00.000Z");
    const initialInput = {
      currentStep: 2,
      wentWell: "초안",
      blockers: "",
      focusItems: ["첫째", "둘째", "셋째"] as [string, string, string],
      baseUpdatedAt: null,
    };

    try {
      const created = await saveWeeklyReviewDraft(owner.id, owner.timeZone, initialInput, now);
      expect(created).toMatchObject({ weekStart: "2026-08-24", currentStep: 2 });

      const repeated = await saveWeeklyReviewDraft(owner.id, owner.timeZone, initialInput, now);
      expect(repeated.id).toBe(created.id);
      await expect(saveWeeklyReviewDraft(owner.id, owner.timeZone, {
        ...initialInput,
        wentWell: "revision 없는 변경",
      }, now)).rejects.toMatchObject({ status: 409, code: "REVIEW_SAVE_CONFLICT" });

      const updated = await saveWeeklyReviewDraft(owner.id, owner.timeZone, {
        ...initialInput,
        currentStep: 5,
        wentWell: "복원할 최신 값",
        baseUpdatedAt: created.updatedAt,
      }, now);
      expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(new Date(created.updatedAt).getTime());
      await expect(
        getDb().insert(weeklyReviews).values({
          userId: owner.id,
          weekStart: "2026-08-17",
        }),
      ).rejects.toMatchObject({ cause: { code: "23505" } });

      expect(await getWeeklyReviewPageState(owner.id)).toMatchObject({
        activeReview: {
          id: created.id,
          currentStep: 5,
          wentWell: "복원할 최신 값",
        },
        history: [],
      });
      expect(await getWeeklyReviewPageState(stranger.id)).toMatchObject({
        activeReview: null,
        history: [],
      });
      await expect(completeWeeklyReview(
        stranger.id,
        stranger.timeZone,
        created.id,
        { ...initialInput, baseUpdatedAt: updated.updatedAt },
        now,
      )).rejects.toMatchObject({ status: 404 });

      await expect(deleteWeeklyReviewDraft(owner.id, created.id, {
        baseUpdatedAt: created.updatedAt,
      })).rejects.toMatchObject({ status: 409, code: "REVIEW_SAVE_CONFLICT" });
      await expect(deleteWeeklyReviewDraft(owner.id, created.id, {
        baseUpdatedAt: updated.updatedAt,
      })).resolves.toEqual({ id: created.id });
      expect((await getWeeklyReviewPageState(owner.id)).activeReview).toBeNull();
    } finally {
      await deleteUsers(owner.id, stranger.id);
    }
  });

  it("returns one immutable result for concurrent completion retries", async () => {
    const [owner] = await createUsers(1);
    const now = new Date("2026-08-26T03:00:00.000Z");

    try {
      const draft = await saveWeeklyReviewDraft(owner.id, owner.timeZone, {
        currentStep: 5,
        wentWell: "동시 완료",
        blockers: "",
        focusItems: ["집중 1", "집중 2", "집중 3"],
        baseUpdatedAt: null,
      }, now);
      const input = {
        currentStep: 5,
        wentWell: draft.wentWell,
        blockers: draft.blockers,
        focusItems: draft.focusItems,
        baseUpdatedAt: draft.updatedAt,
      };

      const [first, second] = await Promise.all([
        completeWeeklyReview(owner.id, owner.timeZone, draft.id, input, now),
        completeWeeklyReview(owner.id, owner.timeZone, draft.id, input, now),
      ]);

      expect(second).toEqual(first);
      expect(first.completedAt).toBe(now.toISOString());
      expect(first.snapshot).toMatchObject({ version: 1 });
      expect((await getWeeklyReviewPageState(owner.id)).history).toHaveLength(1);
    } finally {
      await deleteUsers(owner.id);
    }
  });

  it("finalizes all supported metrics once and only permits completed reflection edits", async () => {
    const [owner, stranger] = await createUsers();
    const now = new Date("2026-08-26T03:00:00.000Z");

    try {
      const [progressedProject] = await getDb().insert(projects).values({
        userId: owner.id,
        name: "진전 프로젝트",
        status: "active",
      }).returning();
      const [childOnlyProject] = await getDb().insert(projects).values({
        userId: owner.id,
        name: "하위 작업만 완료 프로젝트",
        status: "active",
      }).returning();
      await getDb().insert(projects).values([
        { userId: owner.id, name: "다음 행동 없음", status: "active" },
        {
          userId: owner.id,
          name: "이번 주 완료 프로젝트",
          status: "completed",
          completedAt: new Date("2026-08-25T04:00:00.000Z"),
        },
      ]);
      const [estimatedRoot] = await getDb().insert(tasks).values({
        userId: owner.id,
        projectId: progressedProject.id,
        title: "예상시간 있는 완료",
        status: "done",
        durationMinutes: 45,
        completedAt: new Date("2026-08-25T01:00:00.000Z"),
        createdAt: new Date("2026-08-24T01:00:00.000Z"),
        updatedAt: new Date("2026-08-25T01:00:00.000Z"),
      }).returning();
      await getDb().insert(tasks).values([
        {
          userId: owner.id,
          projectId: progressedProject.id,
          parentTaskId: estimatedRoot.id,
          title: "집계에서 제외할 하위 완료",
          status: "done",
          durationMinutes: 120,
          completedAt: new Date("2026-08-25T01:30:00.000Z"),
          createdAt: new Date("2026-08-24T01:30:00.000Z"),
        },
        {
          userId: owner.id,
          projectId: progressedProject.id,
          title: "예상시간 없는 완료",
          status: "done",
          completedAt: new Date("2026-08-25T02:00:00.000Z"),
          createdAt: new Date("2026-08-24T02:00:00.000Z"),
        },
      ]);
      const [childOnlyParent] = await getDb().insert(tasks).values({
        userId: owner.id,
        projectId: childOnlyProject.id,
        title: "기간 밖에 만든 상위 작업",
        status: "inbox",
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
        updatedAt: new Date("2026-08-01T00:00:00.000Z"),
      }).returning();
      await getDb().insert(tasks).values({
        userId: owner.id,
        projectId: childOnlyProject.id,
        parentTaskId: childOnlyParent.id,
        title: "하위 작업만 이번 주 완료",
        status: "done",
        completedAt: new Date("2026-08-25T02:30:00.000Z"),
        createdAt: new Date("2026-08-24T02:30:00.000Z"),
        updatedAt: new Date("2026-08-25T02:30:00.000Z"),
      });
      const [outstanding] = await getDb().insert(tasks).values({
        userId: owner.id,
        title: "리뷰 시점 정리 대기",
        status: "active",
        dueOn: "2026-08-26",
        createdAt: new Date("2026-08-24T03:00:00.000Z"),
      }).returning();
      await getDb().insert(timeBlocks).values({
        userId: owner.id,
        taskId: outstanding.id,
        startsAt: new Date("2026-08-25T05:00:00.000Z"),
        endsAt: new Date("2026-08-25T06:00:00.000Z"),
        timeZone: owner.timeZone,
      });
      await getDb().insert(ledgerEntries).values([
        ledgerRow(owner.id, "current-income", "2026-08-25", "income", 1_000, "included"),
        ledgerRow(owner.id, "current-expense", "2026-08-25", "expense", 400, "included"),
        ledgerRow(owner.id, "excluded-expense", "2026-08-25", "expense", 999, "excluded"),
        ledgerRow(owner.id, "review-expense", "2026-08-25", "expense", 888, "review"),
        ledgerRow(owner.id, "previous-expense", "2026-08-18", "expense", 250, "included"),
      ]);

      const draft = await saveWeeklyReviewDraft(owner.id, owner.timeZone, {
        currentStep: 5,
        wentWell: "처음 회고",
        blockers: "처음 장애물",
        focusItems: ["집중 1", "집중 2", "집중 3"],
        baseUpdatedAt: null,
      }, now);
      const completed = await completeWeeklyReview(owner.id, owner.timeZone, draft.id, {
        currentStep: 5,
        wentWell: draft.wentWell,
        blockers: draft.blockers,
        focusItems: draft.focusItems,
        baseUpdatedAt: draft.updatedAt,
      }, new Date("2026-08-26T04:00:00.000Z"));

      expect(completed.snapshot).toMatchObject({
        version: 1,
        period: {
          weekStart: "2026-08-24",
          periodEnd: "2026-08-26",
          timeZone: "Asia/Seoul",
        },
        tasks: {
          createdCount: 3,
          completedCount: 2,
          completedEstimatedMinutes: 45,
          completedUnestimatedCount: 1,
          outstandingCount: 1,
        },
        projects: {
          progressedCount: 1,
          progressedNames: ["진전 프로젝트"],
          completedCount: 1,
          noNextActionCount: 2,
        },
        calendar: {
          status: "unavailable",
          busyMinutes: null,
          taskBlockMinutes: 60,
        },
        ledger: {
          income: 1_000,
          expense: 400,
          cashFlow: 600,
          previousComparableExpense: 250,
          expenseDelta: 150,
          expenseChangeRate: 0.6,
        },
      });
      const immutableSnapshot = structuredClone(completed.snapshot);
      const immutableCompletedAt = completed.completedAt;

      const repeated = await completeWeeklyReview(owner.id, owner.timeZone, draft.id, {
        currentStep: 5,
        wentWell: "반복 요청이 덮어쓰면 안 됨",
        blockers: "",
        focusItems: ["다른 1", "다른 2", "다른 3"],
        baseUpdatedAt: draft.updatedAt,
      }, new Date("2026-08-26T05:00:00.000Z"));
      expect(repeated).toMatchObject({
        wentWell: "처음 회고",
        completedAt: immutableCompletedAt,
        snapshot: immutableSnapshot,
      });

      await getDb().update(tasks).set({ durationMinutes: 999 }).where(eq(tasks.id, estimatedRoot.id));
      await getDb().update(projects).set({ name: "나중에 바뀐 이름" }).where(eq(projects.id, progressedProject.id));
      await getDb().update(ledgerEntries).set({ amount: 999_999 }).where(eq(ledgerEntries.id, "current-expense"));
      const persisted = (await getWeeklyReviewPageState(owner.id)).history[0];
      expect(persisted.snapshot).toEqual(immutableSnapshot);

      const edited = await updateCompletedWeeklyReview(owner.id, completed.id, {
        wentWell: "수정한 회고",
        blockers: "수정한 장애물",
        baseUpdatedAt: completed.updatedAt,
      }, new Date("2026-08-26T04:00:00.000Z"));
      expect(edited).toMatchObject({
        wentWell: "수정한 회고",
        focusItems: ["집중 1", "집중 2", "집중 3"],
        completedAt: immutableCompletedAt,
        snapshot: immutableSnapshot,
      });
      expect(new Date(edited.updatedAt).getTime()).toBeGreaterThan(new Date(completed.updatedAt).getTime());

      await expect(updateCompletedWeeklyReview(owner.id, completed.id, {
        wentWell: "stale",
        blockers: "",
        baseUpdatedAt: completed.updatedAt,
      })).rejects.toMatchObject({ status: 409, code: "REVIEW_SAVE_CONFLICT" });
      await expect(updateCompletedWeeklyReview(stranger.id, completed.id, {
        wentWell: "침범",
        blockers: "",
        baseUpdatedAt: edited.updatedAt,
      })).rejects.toMatchObject({ status: 404 });
      await expect(deleteWeeklyReviewDraft(owner.id, completed.id, {
        baseUpdatedAt: edited.updatedAt,
      })).rejects.toMatchObject({ status: 409, code: "REVIEW_ALREADY_COMPLETED" });
    } finally {
      await deleteUsers(owner.id, stranger.id);
    }
  });

  it.each([
    { sameCard: false, expense: 800, previousComparableExpense: 500 },
    { sameCard: true, expense: 400, previousComparableExpense: 250 },
  ])("reconciles both review periods with card identity (same card: $sameCard)", async ({
    sameCard,
    expense,
    previousComparableExpense,
  }) => {
    const [owner] = await createUsers(1);
    const now = new Date("2026-08-26T03:00:00.000Z");

    try {
      const [scheduledCard, otherCard] = await getDb().insert(creditCards).values(
        ["고정비 카드", "다른 카드"].map((name) => ({
          userId: owner.id,
          name,
          statementClosingDay: 14,
          paymentDay: 25,
        })),
      ).returning();
      for (const [date, amount] of [["2026-08-25", 400], ["2026-08-18", 250]] as const) {
        const entry = {
          ...ledgerRow(owner.id, randomUUID(), date, "expense", amount, "included"),
          title: `정기 결제 ${date}`,
          account: scheduledCard.name,
          paymentMethod: "credit-card",
        };
        await getDb().insert(ledgerEntries).values([
          { ...entry, cadence: "fixed", repeat: "monthly" },
          {
            ...entry,
            id: randomUUID(),
            settled: true,
            source: "hyundai-card",
            account: sameCard ? scheduledCard.name : otherCard.name,
            creditCardId: sameCard ? scheduledCard.id : otherCard.id,
          },
        ]);
      }

      const expectedMetrics = {
        income: 0,
        expense,
        cashFlow: -expense,
        previousComparableExpense,
        expenseDelta: expense - previousComparableExpense,
        expenseChangeRate: 0.6,
      };
      const preview = await getWeeklyReviewPreview(owner.id, owner.timeZone, "2026-08-24", now);
      expect(preview.ledger).toEqual(expectedMetrics);

      const draft = await saveWeeklyReviewDraft(owner.id, owner.timeZone, {
        currentStep: 5,
        wentWell: "카드별 고정비 대조",
        blockers: "",
        focusItems: ["지출 확인", "고정비 확인", "다음 주 계획"],
        baseUpdatedAt: null,
      }, now);
      const completed = await completeWeeklyReview(owner.id, owner.timeZone, draft.id, {
        currentStep: 5,
        wentWell: draft.wentWell,
        blockers: draft.blockers,
        focusItems: draft.focusItems,
        baseUpdatedAt: draft.updatedAt,
      }, now);
      expect(completed.snapshot?.ledger).toEqual(expectedMetrics);
      expect((await getWeeklyReviewPageState(owner.id)).history[0].snapshot?.ledger).toEqual(expectedMetrics);
    } finally {
      await deleteUsers(owner.id);
    }
  });

  it("keeps complete history to 12 rows and caps preserved project names at 10", async () => {
    const [owner] = await createUsers(1);
    const now = new Date("2026-08-26T03:00:00.000Z");

    try {
      const projectRows = await getDb().insert(projects).values(
        Array.from({ length: 11 }, (_, index) => ({
          userId: owner.id,
          name: `진전 프로젝트 ${String(index + 1).padStart(2, "0")}`,
          status: "active" as const,
        })),
      ).returning();
      await getDb().insert(tasks).values(projectRows.map((project, index) => ({
        userId: owner.id,
        projectId: project.id,
        title: `완료 작업 ${index + 1}`,
        status: "done" as const,
        completedAt: new Date("2026-08-25T01:00:00.000Z"),
        createdAt: new Date("2026-08-24T01:00:00.000Z"),
      })));

      const preview = await getWeeklyReviewPreview(owner.id, owner.timeZone, "2026-08-24", now);
      expect(preview.projects.progressedCount).toBe(11);
      expect(preview.projects.progressedNames).toHaveLength(10);

      await getDb().insert(weeklyReviews).values(
        Array.from({ length: 13 }, (_, index) => {
          const weekStart = new Date(Date.UTC(2026, 4, 25 + index * 7));
          const weekKey = weekStart.toISOString().slice(0, 10);
          const completedAt = new Date(Date.UTC(2026, 4, 31 + index * 7, 12));
          return {
            userId: owner.id,
            weekStart: weekKey,
            currentStep: 5,
            wentWell: `회고 ${index}`,
            focusItems: ["1", "2", "3"] as [string, string, string],
            snapshot: staticSnapshot(weekKey, completedAt),
            completedAt,
            createdAt: completedAt,
            updatedAt: completedAt,
          };
        }),
      );

      const state = await getWeeklyReviewPageState(owner.id);
      expect(state.history).toHaveLength(12);
      expect(state.history[0].wentWell).toBe("회고 12");
      expect(state.history.at(-1)?.wentWell).toBe("회고 1");
      expect(state).toMatchObject({ total: 13, page: 1, pageCount: 2 });
      const archive = await getWeeklyReviewPageState(owner.id, 2);
      expect(archive.history).toHaveLength(1);
      expect(archive.history[0].wentWell).toBe("회고 0");
    } finally {
      await deleteUsers(owner.id);
    }
  });
});

async function createUsers(count = 2) {
  return getDb().insert(users).values(
    Array.from({ length: count }, () => ({
      email: `review-${randomUUID()}@life-os.local`,
      timeZone: "Asia/Seoul",
    })),
  ).returning();
}

async function deleteUsers(...userIds: string[]) {
  for (const userId of userIds) {
    await getDb().delete(users).where(eq(users.id, userId));
  }
}

function ledgerRow(
  userId: string,
  id: string,
  date: string,
  kind: "income" | "expense",
  amount: number,
  aggregationStatus: "included" | "excluded" | "review",
) {
  return {
    id,
    userId,
    title: id,
    amount,
    kind,
    cadence: "variable",
    category: "기타",
    date,
    repeat: "none",
    account: "현금",
    aggregationStatus,
  };
}

function staticSnapshot(weekStart: string, capturedAt: Date): WeeklyReviewSnapshotV1 {
  return {
    version: 1,
    period: {
      weekStart,
      periodEnd: weekStart,
      timeZone: "Asia/Seoul",
      capturedAt: capturedAt.toISOString(),
    },
    tasks: {
      createdCount: 0,
      completedCount: 0,
      completedEstimatedMinutes: 0,
      completedUnestimatedCount: 0,
      outstandingCount: 0,
    },
    projects: {
      progressedCount: 0,
      progressedNames: [],
      completedCount: 0,
      noNextActionCount: 0,
      noNextActionNames: [],
    },
    calendar: { status: "unavailable", busyMinutes: null, taskBlockMinutes: 0 },
    ledger: {
      income: 0,
      expense: 0,
      cashFlow: 0,
      previousComparableExpense: 0,
      expenseDelta: 0,
      expenseChangeRate: null,
    },
  };
}
