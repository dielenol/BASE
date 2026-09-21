import { describe, expect, it } from "vitest";

import { getLearningDate, getLearningWeekStart, learningPageSchema, learningReviewInputSchema, selectedLearningWeek, shiftLearningDate, studySessionInputSchema } from "@learning/lib/domain/calendar";

describe("learning calendar and history inputs", () => {
  it("uses the owner's day and week across the Seoul and Los Angeles week boundary", () => {
    const now = new Date("2026-09-21T00:30:00Z");
    expect(getLearningDate(now, "Asia/Seoul")).toBe("2026-09-21");
    expect(getLearningDate(now, "America/Los_Angeles")).toBe("2026-09-20");
    expect(getLearningWeekStart(now, "Asia/Seoul")).toBe("2026-09-21");
    expect(getLearningWeekStart(now, "America/Los_Angeles")).toBe("2026-09-14");
  });

  it("normalizes week selection and calendar navigation without daylight-saving shifts", () => {
    expect(selectedLearningWeek("2026-03-08", "2026-09-22")).toBe("2026-03-02");
    expect(selectedLearningWeek("2099-01-01", "2026-09-22")).toBe("2026-09-21");
    expect(selectedLearningWeek("2026-02-30", "2026-09-22")).toBe("2026-09-21");
    expect(shiftLearningDate("2026-03-02", 7)).toBe("2026-03-09");
  });

  it("rejects impossible dates, invalid durations and non-Monday reviews", () => {
    const session = { durationMinutes: 40, activityType: "theory", studiedOn: "2026-02-28", note: "읽기" };
    expect(studySessionInputSchema.safeParse(session).success).toBe(true);
    expect(studySessionInputSchema.safeParse({ ...session, studiedOn: "2026-02-30" }).success).toBe(false);
    expect(studySessionInputSchema.safeParse({ ...session, durationMinutes: 721 }).success).toBe(false);
    const review = { weekStart: "2026-09-21", wins: "확인한 테스트와 학습 결과를 충분한 길이로 기록했습니다.", blockers: "재현 가능한 문제와 원인을 기록했습니다.", nextPlan: "다음 주에는 재현 테스트를 추가해 새 동작을 검증합니다.", energyScore: 3 };
    expect(learningReviewInputSchema.safeParse(review).success).toBe(true);
    expect(learningReviewInputSchema.safeParse({ ...review, weekStart: "2026-09-22" }).success).toBe(false);
  });

  it("bounds pagination input", () => {
    expect(learningPageSchema.parse("2")).toBe(2);
    for (const input of [undefined, "-1", "2.4", "NaN", "1000001"]) expect(learningPageSchema.parse(input)).toBe(1);
  });
});
