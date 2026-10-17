import { z } from "zod";
export const createAgentPlanSchema = z.object({ mode: z.enum(["current", "next"]) }).strict();
export const approveAgentPlanSchema = z.object({
  taskIds: z.array(z.uuid()).min(1).max(3).refine((ids) => new Set(ids).size === ids.length, "작업 선택이 중복되었습니다."),
  expectedHash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
