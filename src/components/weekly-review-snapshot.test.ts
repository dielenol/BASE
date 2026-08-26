/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { WeeklyReviewSnapshot } from "@/components/weekly-review-snapshot";
import type { WeeklyReviewSnapshotV1 } from "@/modules/reviews/types";

afterEach(cleanup);

describe("WeeklyReviewSnapshot", () => {
  it("shows every persisted metric and project name in completed history", () => {
    render(createElement(WeeklyReviewSnapshot, { snapshot }));

    expect(screen.getByText("완료 작업 예상시간")).toBeInTheDocument();
    expect(screen.getByText("예상시간 미입력")).toBeInTheDocument();
    expect(screen.getByText("현금흐름")).toBeInTheDocument();
    expect(screen.getByText("전주 동일 기간 지출")).toBeInTheDocument();
    expect(screen.getByText("30,000원")).toBeInTheDocument();
    expect(screen.getByText("진전 프로젝트")).toBeInTheDocument();
    expect(screen.getByText("다음 행동 없음 프로젝트")).toBeInTheDocument();
  });
});

const snapshot: WeeklyReviewSnapshotV1 = {
  version: 1,
  period: {
    weekStart: "2026-08-24",
    periodEnd: "2026-08-26",
    timeZone: "Asia/Seoul",
    capturedAt: "2026-08-26T04:00:00.000Z",
  },
  tasks: {
    createdCount: 2,
    completedCount: 1,
    completedEstimatedMinutes: 45,
    completedUnestimatedCount: 1,
    outstandingCount: 3,
  },
  projects: {
    progressedCount: 1,
    progressedNames: ["진전 프로젝트"],
    completedCount: 0,
    noNextActionCount: 1,
    noNextActionNames: ["다음 행동 없음 프로젝트"],
  },
  calendar: {
    status: "available",
    busyMinutes: 120,
    taskBlockMinutes: 60,
  },
  ledger: {
    income: 100_000,
    expense: 40_000,
    cashFlow: 60_000,
    previousComparableExpense: 30_000,
    expenseDelta: 10_000,
    expenseChangeRate: 1 / 3,
  },
};
