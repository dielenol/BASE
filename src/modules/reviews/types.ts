import type {
  WeeklyReviewFocusItems,
  WeeklyReviewSnapshotV1,
} from "@life-os/db-schema";

export type { WeeklyReviewFocusItems, WeeklyReviewSnapshotV1 };

export type WeeklyReviewPayload = {
  id: string;
  weekStart: string;
  currentStep: number;
  wentWell: string;
  blockers: string;
  focusItems: WeeklyReviewFocusItems;
  focusTaskIds?: Array<string | null>;
  focusTasks?: Array<{ id: string; title: string; status: string; deleted: boolean }>;
  snapshot: WeeklyReviewSnapshotV1 | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type WeeklyReviewDraftValues = {
  currentStep: number;
  wentWell: string;
  blockers: string;
  focusItems: WeeklyReviewFocusItems;
  focusTaskIds?: Array<string | null>;
};
