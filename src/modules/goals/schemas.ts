import { z } from "zod";
import { dateKeySchema } from "@/lib/validation";

export const goalStatusSchema = z.enum(["active", "completed", "archived"]);
export const createGoalSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(5000).nullable().default(null),
  areaId: z.uuid().nullable().default(null),
  dueOn: dateKeySchema.nullable().default(null),
  progressPercent: z.number().int().min(0).max(100).default(0),
  status: goalStatusSchema.default("active"),
  projectIds: z.array(z.uuid()).max(100).default([]).transform((ids) => [...new Set(ids)]),
}).strict();
export const updateGoalSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  areaId: z.uuid().nullable().optional(),
  dueOn: dateKeySchema.nullable().optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
  status: goalStatusSchema.optional(),
  projectIds: z.array(z.uuid()).max(100).transform((ids) => [...new Set(ids)]).optional(),
}).strict().refine((input) => Object.keys(input).length > 0, "변경할 값을 입력하세요.");
export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
