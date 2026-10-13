import { z } from "zod";
import { dateKeySchema } from "@/lib/validation";
export const planningPreviewSchema = z.object({ mode: z.enum(["current", "next"]).default("current") }).strict();
export const planningApplySchema = z.object({ token: z.string().min(1).max(200_000), requestId: z.uuid(), taskIds: z.array(z.uuid()).min(1).max(100).refine((ids) => new Set(ids).size === ids.length) }).strict();
export const planningTokenSchema = z.object({
  version: z.literal(1), userId: z.uuid(), calendarId: z.uuid(), fingerprint: z.string().regex(/^[a-f0-9]{64}$/), mode: z.enum(["current", "next"]),
  issuedAt: z.iso.datetime(), expiresAt: z.iso.datetime(), timeZone: z.string().min(1),
  period: z.object({ start: dateKeySchema, end: dateKeySchema, days: z.array(dateKeySchema).min(1).max(7) }).strict(),
  proposals: z.array(z.object({ taskId: z.uuid(), title: z.string(), day: dateKeySchema, startsAt: z.iso.datetime({ offset: true }), endsAt: z.iso.datetime({ offset: true }), durationMinutes: z.number().int().positive().max(1440), dueOn: dateKeySchema.nullable() }).strict()).max(100),
}).strict();
export type PlanningApplyInput = z.infer<typeof planningApplySchema>;
export type PlanningToken = z.infer<typeof planningTokenSchema>;
