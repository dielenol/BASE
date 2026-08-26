import { describe, expect, it } from "vitest";

import {
  completeWeeklyReviewSchema,
  saveWeeklyReviewDraftSchema,
  updateCompletedWeeklyReviewSchema,
} from "@/modules/reviews/schemas";

const baseUpdatedAt = "2026-08-26T03:00:00.000Z";

describe("weekly review schemas", () => {
  it("allows an incomplete autosave draft", () => {
    expect(saveWeeklyReviewDraftSchema.parse({
      currentStep: 5,
      wentWell: "",
      blockers: "",
      focusItems: ["", "", ""],
      baseUpdatedAt: null,
    })).toMatchObject({ focusItems: ["", "", ""] });
  });

  it("requires all three trimmed focus items to complete", () => {
    const result = completeWeeklyReviewSchema.safeParse({
      currentStep: 5,
      wentWell: "선택 회고",
      blockers: "",
      focusItems: ["첫째", "   ", "셋째"],
      baseUpdatedAt,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ path: ["focusItems", 1] }),
      ]));
    }
  });

  it("only accepts reflection text within the length limit on completed edits", () => {
    expect(updateCompletedWeeklyReviewSchema.safeParse({
      wentWell: "가".repeat(4_001),
      blockers: "",
      baseUpdatedAt,
    }).success).toBe(false);
    expect(updateCompletedWeeklyReviewSchema.parse({
      wentWell: "수정한 회고",
      blockers: "수정한 장애물",
      baseUpdatedAt,
    })).toEqual({
      wentWell: "수정한 회고",
      blockers: "수정한 장애물",
      baseUpdatedAt,
    });
  });
});
