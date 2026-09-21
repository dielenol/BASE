import { z } from "zod";

import { dateKeySchema } from "@/lib/validation";

export function getLearningDate(date = new Date(), timeZone = "Asia/Seoul") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function shiftLearningDate(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function learningWeekForDate(dateKey: string) {
  const day = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
  return shiftLearningDate(dateKey, -(day === 0 ? 6 : day - 1));
}

export function getLearningWeekStart(date = new Date(), timeZone = "Asia/Seoul") {
  return learningWeekForDate(getLearningDate(date, timeZone));
}

export function selectedLearningWeek(value: unknown, today: string) {
  const parsed = dateKeySchema.safeParse(value);
  return learningWeekForDate(parsed.success && parsed.data <= today ? parsed.data : today);
}

export const learningPageSchema = z.coerce.number().int().min(1).max(1_000_000).catch(1);

export const learningAssignmentStatusSchema = z.enum([
  "assigned", "in_progress", "submitted", "needs_revision", "verified",
]);

export const studySessionInputSchema = z.object({
  durationMinutes: z.coerce.number().int().min(1).max(720),
  activityType: z.enum(["theory", "practice", "project", "review"]),
  studiedOn: dateKeySchema,
  note: z.string().trim().max(1000),
});

export const studySessionIdentitySchema = z.object({
  sessionId: z.uuid(),
  baseUpdatedAt: z.string().datetime({ offset: true }),
});

export const learningReviewInputSchema = z.object({
  weekStart: dateKeySchema.refine((value) => learningWeekForDate(value) === value, "회고 주의 월요일을 선택하세요."),
  wins: z.string().trim().min(20).max(4000),
  blockers: z.string().trim().min(10).max(4000),
  nextPlan: z.string().trim().min(20).max(4000),
  energyScore: z.coerce.number().int().min(1).max(5),
  baseUpdatedAt: z.string().datetime({ offset: true }).optional(),
});
