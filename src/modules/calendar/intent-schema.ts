import { z } from "zod";
import { isValidTimeZone } from "@/modules/settings/schemas";

export const activeIntentStatuses = ["pending", "processing", "failed", "conflict", "paused"];
export const intentPayloadSchema = z.object({
  googleEventId: z.string().min(1).max(1024).optional(),
  summary: z.string().trim().min(1).max(1024),
  description: z.string().max(8192).nullable().optional(),
  location: z.string().max(1024).nullable().optional(),
  startsAt: z.string().max(64), endsAt: z.string().max(64),
  allDay: z.boolean().optional(),
  timeZone: z.string().refine(isValidTimeZone).optional(),
  extendedProperties: z.object({ private: z.object({
    lifeOsTaskId: z.string().uuid().optional(), lifeOsTimeBlockId: z.string().uuid().optional(),
  }) }).optional(),
}).refine((value) => Number.isFinite(Date.parse(value.startsAt)) && Date.parse(value.endsAt) > Date.parse(value.startsAt), "올바른 일정 시간 범위가 필요합니다.");

export const rollbackBlockSchema = z.object({
  id: z.string().uuid(), userId: z.string().uuid(), taskId: z.string().uuid(),
  externalCalendarId: z.string().uuid().nullable(), externalEventId: z.string().uuid().nullable(),
  startsAt: z.coerce.date(), endsAt: z.coerce.date(), timeZone: z.string().refine(isValidTimeZone),
});

const intentBase = z.object({
  id: z.string().uuid(), userId: z.string().uuid(), externalCalendarId: z.string().uuid(),
  externalEventId: z.string().uuid().nullable(), expectedEtag: z.string().nullable().optional(),
  rollbackBlocks: z.array(rollbackBlockSchema).nullable().optional(),
});
export const backupCalendarIntentSchema = z.discriminatedUnion("operation", [
  intentBase.extend({ operation: z.literal("create_event"), payload: intentPayloadSchema.refine((value) => Boolean(value.googleEventId)) }),
  intentBase.extend({ operation: z.literal("update_event"), payload: intentPayloadSchema }),
  intentBase.extend({ operation: z.literal("delete_event"), payload: z.object({}) }),
]);
