/** Persisted data contracts. Runtime validation belongs to the application. */
export type AgentRunStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted";
export type AgentRunKind = "today_digest" | "chat_turn";
export type AgentRuntimeBinding = { threadId: string; turnId: string; usageTotal?: AgentUsage };
export type AgentRunResult = { summary: string; recommendations: Array<{ taskId: string; reason: string }>; safetyWarnings: string[]; sourceIds?: string[]; actionIds?: string[]; thinkingProposalId?: string };
export type AgentSource = { sourceId: string; kind: string; id: string; title: string; url: string; excerpt: string; revision: string };
export type AgentUsage = { inputTokens: number | null; cachedInputTokens: number | null; outputTokens: number | null; reasoningOutputTokens: number | null; totalTokens: number | null };
export type AgentRateLimits = { observedAt: string; windows: Array<{ id: string; usedPercent: number; windowMinutes: number | null; resetsAt: string | null }> };
export type AgentTelemetry = { model: string | null; reasoningEffort: string | null; defaultReasoningEffort?: string | null; startedAt: string | null; finishedAt: string | null; elapsedMs: number | null; usage: AgentUsage; usageScope: "turn"; rateLimits: AgentRateLimits | null };
export type AgentProgress = { revision: number; phase: "starting" | "retrieving" | "drafting" | "finalizing"; draftText: string; telemetry: AgentTelemetry };
export type AgentEventCode = "queued" | "claimed" | "retrying" | "succeeded" | "failed" | "cancelled" | "interrupted";
export type AgentIntegrationScope = "read" | "propose";
export type AgentProposalStatus = "pending" | "approved" | "rejected" | "applied";
