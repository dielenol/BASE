import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { agentFailureCodeSchema, agentProgressSchema, agentRuntimeBindingSchema, agentRunResultSchema, createAgentChatTurnSchema } from "./schemas";

describe("agent output boundary", () => {
  it("accepts legacy telemetry and a bounded, separately reported model default", () => {
    const telemetry = { model: "reported-model", reasoningEffort: null, startedAt: null, finishedAt: null, elapsedMs: 0, usage: { inputTokens: null, cachedInputTokens: null, outputTokens: null, reasoningOutputTokens: null, totalTokens: null }, usageScope: "turn", rateLimits: null };
    const progress = { revision: 1, phase: "starting", draftText: "", telemetry };
    expect(agentProgressSchema.safeParse(progress).success).toBe(true);
    expect(agentProgressSchema.parse({ ...progress, telemetry: { ...telemetry, defaultReasoningEffort: "medium" } }).telemetry.defaultReasoningEffort).toBe("medium");
    expect(agentProgressSchema.safeParse({ ...progress, telemetry: { ...telemetry, defaultReasoningEffort: "private-provider-value" } }).success).toBe(false);
  });
  it("accepts only bounded structured results with unique evidence", () => {
    const recommendation = { taskId: randomUUID(), reason: "마감" };
    const result = { summary: "오늘", recommendations: [recommendation], safetyWarnings: [] };
    expect(agentRunResultSchema.safeParse(result).success).toBe(true);
    expect(agentRunResultSchema.safeParse({ ...result, recommendations: [recommendation, recommendation] }).success).toBe(false);
    expect(agentRunResultSchema.safeParse({ ...result, rawStdout: "untrusted" }).success).toBe(false);
    expect(agentRunResultSchema.safeParse({ ...result, recommendations: Array.from({ length: 4 }, () => ({ ...recommendation, taskId: randomUUID() })) }).success).toBe(false);
    expect(agentRunResultSchema.safeParse({ ...result, summary: " " }).success).toBe(false);
    expect(agentFailureCodeSchema.safeParse("Authorization: secret").success).toBe(false);
  });
  it("bounds chat input and prevents host/native IDs from browser-controlled fields", () => {
    const input = { requestId: randomUUID(), prompt: "질문" };
    expect(createAgentChatTurnSchema.safeParse(input).success).toBe(true);
    expect(createAgentChatTurnSchema.safeParse({ ...input, prompt: " ".repeat(10) }).success).toBe(false);
    expect(createAgentChatTurnSchema.safeParse({ ...input, prompt: "가".repeat(4001) }).success).toBe(false);
    expect(createAgentChatTurnSchema.safeParse({ ...input, runtimeThreadId: "forged" }).success).toBe(false);
    expect(agentRuntimeBindingSchema.safeParse({ threadId: "thread", turnId: "turn" }).success).toBe(true);
    expect(agentRuntimeBindingSchema.safeParse({ threadId: "thread", turnId: "turn", hostId: "forged" }).success).toBe(false);
  });
});
