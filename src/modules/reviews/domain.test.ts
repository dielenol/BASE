import { describe, expect, it } from "vitest";

import { getBusyMinutes } from "@/modules/calendar/layout";
import {
  getExpenseComparison,
  getWeeklyReviewPeriod,
  getWeeklyReviewUtcRange,
  getWeeklyReviewWeekStart,
  listReviewDateKeys,
  sumOverlappingMinutes,
} from "@/modules/reviews/domain";

describe("weekly review periods", () => {
  it("uses the user's local Monday around a UTC day boundary", () => {
    const now = new Date("2026-08-23T15:30:00.000Z");

    expect(getWeeklyReviewWeekStart(now, "Asia/Seoul")).toBe("2026-08-24");
    expect(getWeeklyReviewWeekStart(now, "UTC")).toBe("2026-08-17");
  });

  it("clamps an older draft to its Sunday and compares the same weekday span", () => {
    expect(
      getWeeklyReviewPeriod(
        "2026-08-10",
        new Date("2026-08-26T12:00:00.000Z"),
        "Asia/Seoul",
      ),
    ).toEqual({
      weekStart: "2026-08-10",
      periodEnd: "2026-08-16",
      previousStart: "2026-08-03",
      previousEnd: "2026-08-09",
    });
  });

  it("uses today for the current week and creates an equal-length previous period", () => {
    const period = getWeeklyReviewPeriod(
      "2026-08-24",
      new Date("2026-08-26T03:00:00.000Z"),
      "Asia/Seoul",
    );

    expect(period.periodEnd).toBe("2026-08-26");
    expect(period.previousStart).toBe("2026-08-17");
    expect(period.previousEnd).toBe("2026-08-19");
    expect(listReviewDateKeys(period.weekStart, period.periodEnd)).toEqual([
      "2026-08-24",
      "2026-08-25",
      "2026-08-26",
    ]);
    expect(listReviewDateKeys(period.previousStart, period.previousEnd)).toHaveLength(3);
  });

  it("honors the shorter DST spring-forward week in UTC", () => {
    const range = getWeeklyReviewUtcRange(
      "2026-03-02",
      "2026-03-08",
      "America/New_York",
    );

    expect(range.startsAt.toISOString()).toBe("2026-03-02T05:00:00.000Z");
    expect(range.endsAt.toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect((range.endsAt.getTime() - range.startsAt.getTime()) / 3_600_000).toBe(167);
  });
});

describe("weekly review metric helpers", () => {
  it("clips task blocks to the captured period while retaining their total duration", () => {
    const range = {
      startsAt: new Date("2026-08-24T00:00:00.000Z"),
      endsAt: new Date("2026-08-25T00:00:00.000Z"),
    };

    expect(sumOverlappingMinutes([
      {
        startsAt: "2026-08-23T23:30:00.000Z",
        endsAt: "2026-08-24T00:30:00.000Z",
      },
      {
        startsAt: "2026-08-24T23:00:00.000Z",
        endsAt: "2026-08-25T01:00:00.000Z",
      },
    ], range)).toBe(90);
  });

  it("counts overlapping calendar events only once inside 08:00~20:00", () => {
    expect(getBusyMinutes([
      {
        id: "first",
        startsAt: "2026-08-24T09:00:00.000Z",
        endsAt: "2026-08-24T11:00:00.000Z",
      },
      {
        id: "second",
        startsAt: "2026-08-24T10:00:00.000Z",
        endsAt: "2026-08-24T12:00:00.000Z",
      },
    ], "2026-08-24", "UTC")).toBe(180);
  });

  it("calculates comparable expense change without inventing a zero baseline rate", () => {
    expect(getExpenseComparison(150_000, 100_000)).toEqual({
      expenseDelta: 50_000,
      expenseChangeRate: 0.5,
    });
    expect(getExpenseComparison(50_000, 0)).toEqual({
      expenseDelta: 50_000,
      expenseChangeRate: null,
    });
  });
});
