import { z } from "zod";
import { thinkingContextSelectionSchema, thinkingProposalPayloadSchema } from "@/modules/thinking/schemas";

export const createAgentRunSchema = z.object({ requestId: z.uuid() }).strict();
export const createAgentChatTurnSchema = z.object({
  requestId: z.uuid(),
  prompt: z.string().trim().min(1).max(4000),
  thinkingSelection: thinkingContextSelectionSchema.optional(),
}).strict();
const tokenCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
export const agentUsageSchema = z.object({ inputTokens: tokenCount, cachedInputTokens: tokenCount, outputTokens: tokenCount, reasoningOutputTokens: tokenCount, totalTokens: tokenCount }).strict();
export const agentRuntimeBindingSchema = z.object({ threadId: z.string().trim().min(1).max(200), turnId: z.string().trim().min(1).max(200), usageTotal: agentUsageSchema.optional() }).strict();
const baseResultSchema = z.object({
  summary: z.string().trim().min(1).max(12_000),
  recommendations: z.array(z.object({ taskId: z.uuid(), reason: z.string().trim().min(1).max(2_000) }).strict()).max(3),
  safetyWarnings: z.array(z.string().trim().min(1).max(2_000)).max(10),
  sourceIds: z.array(z.string().min(1).max(250)).max(40).optional(),
  actionIds: z.array(z.uuid()).max(8).optional(),
}).strict().refine((result) => new Set(result.recommendations.map((item) => item.taskId)).size === result.recommendations.length, "추천 작업이 중복되었습니다.");
export const agentRunResultSchema = baseResultSchema.safeExtend({
  thinkingProposalId: z.uuid().optional(),
});
export const agentCompletionResultSchema = baseResultSchema.safeExtend({ thinkingProposal: thinkingProposalPayloadSchema.optional() });
const instant = z.iso.datetime({ offset: true }).nullable();
export const agentProgressSchema = z.object({
  revision: z.number().int().positive().max(1_000_000),
  phase: z.enum(["starting", "retrieving", "drafting", "finalizing"]),
  draftText: z.string().max(12_000),
  telemetry: z.object({
    model: z.string().min(1).max(200).nullable(), reasoningEffort: z.string().min(1).max(40).nullable(),
    defaultReasoningEffort: z.enum(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]).nullable().optional(),
    startedAt: instant, finishedAt: instant, elapsedMs: z.number().int().nonnegative().max(86_400_000).nullable(),
    usage: agentUsageSchema,
    usageScope: z.literal("turn"),
    rateLimits: z.object({ observedAt: z.iso.datetime({ offset: true }), windows: z.array(z.object({
      id: z.string().min(1).max(200), usedPercent: z.number().min(0).max(100),
      windowMinutes: z.number().int().nonnegative().max(525_600).nullable(), resetsAt: instant,
    }).strict()).max(64) }).strict().nullable(),
  }).strict(),
}).strict();
export const agentFailureCodeSchema = z.enum(["runtime_failed", "runtime_timeout", "invalid_result", "worker_shutdown"]);
