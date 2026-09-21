import { z } from "zod";

const focusItemsSchema = z.tuple([
  z.string().trim().max(240),
  z.string().trim().max(240),
  z.string().trim().max(240),
]);

const reviewTextFields = {
  wentWell: z.string().trim().max(4_000),
  blockers: z.string().trim().max(4_000),
  focusItems: focusItemsSchema,
  focusTaskIds: z.tuple([z.string().uuid().nullable(), z.string().uuid().nullable(), z.string().uuid().nullable()]).optional(),
};

export const saveWeeklyReviewDraftSchema = z.object({
  currentStep: z.number().int().min(0).max(5),
  ...reviewTextFields,
  baseUpdatedAt: z.string().datetime().nullable(),
});

export const completeWeeklyReviewSchema = saveWeeklyReviewDraftSchema.extend({
  baseUpdatedAt: z.string().datetime(),
}).superRefine(
  (value, context) => {
    value.focusItems.forEach((item, index) => {
      if (!item) {
        context.addIssue({
          code: "custom",
          path: ["focusItems", index],
          message: "다음 주 집중 과제 3개를 모두 입력해주세요.",
        });
      }
    });
  },
);

export const updateCompletedWeeklyReviewSchema = z.object({
  wentWell: reviewTextFields.wentWell,
  blockers: reviewTextFields.blockers,
  baseUpdatedAt: z.string().datetime(),
});

export const deleteWeeklyReviewDraftSchema = z.object({
  baseUpdatedAt: z.string().datetime(),
});

export type SaveWeeklyReviewDraftInput = z.infer<typeof saveWeeklyReviewDraftSchema>;
export type CompleteWeeklyReviewInput = z.infer<typeof completeWeeklyReviewSchema>;
export type UpdateCompletedWeeklyReviewInput = z.infer<typeof updateCompletedWeeklyReviewSchema>;
export type DeleteWeeklyReviewDraftInput = z.infer<typeof deleteWeeklyReviewDraftSchema>;
