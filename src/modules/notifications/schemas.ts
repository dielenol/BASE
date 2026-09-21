import { z } from "zod";

const localTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "HH:mm 형식의 시각을 입력해주세요.")
  .refine((value) => Number(value.slice(3)) % 5 === 0, "알림 시각은 5분 단위여야 합니다.");

export const todayDigestScheduleInputSchema = z.object({
  localTime: localTimeSchema,
  enabled: z.boolean(),
  onlyIfUnacknowledged: z.boolean(),
});

export const todayDigestScheduleParamsSchema = z.object({
  scheduleId: z.string().uuid(),
});

export const todayDigestAcknowledgementInputSchema = z.object({
  notificationJobId: z.string().uuid().optional(),
});

const leadMinutesSchema = z.union([
  z.literal(5),
  z.literal(10),
  z.literal(15),
  z.literal(30),
  z.literal(60),
]);

export const notificationPreferenceUpdateSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("today_digest"),
    enabled: z.boolean(),
    localTime: localTimeSchema.optional(),
  }),
  z.object({
    kind: z.literal("time_block_reminder"),
    enabled: z.boolean(),
    leadMinutes: leadMinutesSchema,
  }),
  z.object({
    kind: z.literal("task_due"),
    enabled: z.boolean(),
    localTime: localTimeSchema,
  }),
  z.object({
    kind: z.literal("project_review"),
    enabled: z.boolean(),
    localTime: localTimeSchema,
  }),
]);

export type NotificationPreferenceUpdate = z.infer<
  typeof notificationPreferenceUpdateSchema
>;

export type TodayDigestScheduleInput = z.infer<
  typeof todayDigestScheduleInputSchema
>;
