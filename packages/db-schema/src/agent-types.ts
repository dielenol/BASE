/** Persisted data contracts. Runtime validation belongs to the application. */
export type AgentRunStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled" | "interrupted";
export type AgentRunKind = "today_digest" | "chat_turn";
export type AgentRuntimeBinding = { threadId: string; turnId: string };
export type AgentRunResult = { summary: string; recommendations: Array<{ taskId: string; reason: string }>; safetyWarnings: string[] };
export type AgentEventCode = "queued" | "claimed" | "retrying" | "succeeded" | "failed" | "cancelled" | "interrupted";
export type AgentIntegrationScope = "read" | "propose";
export type AgentProposalStatus = "pending" | "approved" | "rejected" | "applied";
