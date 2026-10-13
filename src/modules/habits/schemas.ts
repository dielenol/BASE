import { z } from "zod";
export const createHabitSchema = z.object({ seriesId: z.uuid(), goalId: z.uuid().nullable().default(null), targetDays: z.number().int().min(1).max(7).default(3) }).strict();
export const updateHabitSchema = z.object({ goalId: z.uuid().nullable().optional(), targetDays: z.number().int().min(1).max(7).optional(), archived: z.boolean().optional() }).strict().refine((input) => Object.keys(input).length > 0);
export type CreateHabitInput = z.infer<typeof createHabitSchema>;
export type UpdateHabitInput = z.infer<typeof updateHabitSchema>;
