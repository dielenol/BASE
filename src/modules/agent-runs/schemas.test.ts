import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { agentFailureCodeSchema, agentRunResultSchema } from "./schemas";

describe("agent output boundary", () => {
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
});
