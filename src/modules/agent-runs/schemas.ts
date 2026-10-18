import { z } from "zod";

export const createAgentRunSchema = z.object({ requestId: z.uuid() }).strict();
export const createAgentChatTurnSchema = z.object({ requestId: z.uuid(), prompt: z.string().trim().min(1).max(4000) }).strict();
export const agentRuntimeBindingSchema = z.object({ threadId: z.string().trim().min(1).max(200), turnId: z.string().trim().min(1).max(200) }).strict();
export const agentRunResultSchema = z.object({
  summary: z.string().trim().min(1).max(12_000),
  recommendations: z.array(z.object({ taskId: z.uuid(), reason: z.string().trim().min(1).max(2_000) }).strict()).max(3),
  safetyWarnings: z.array(z.string().trim().min(1).max(2_000)).max(10),
}).strict().refine((result) => new Set(result.recommendations.map((item) => item.taskId)).size === result.recommendations.length, "추천 작업이 중복되었습니다.");
export const agentFailureCodeSchema = z.enum(["runtime_failed", "runtime_timeout", "invalid_result", "worker_shutdown"]);
