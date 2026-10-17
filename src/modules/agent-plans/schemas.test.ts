import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { approveAgentPlanSchema, createAgentPlanSchema } from "./schemas";

describe("agent plan browser approval input", () => {
  it("requires a unique bounded selection and immutable payload hash", () => {
    const taskId = randomUUID();
    const input = { taskIds: [taskId], expectedHash: "a".repeat(64) };
    expect(approveAgentPlanSchema.safeParse(input).success).toBe(true);
    expect(approveAgentPlanSchema.safeParse({ ...input, taskIds: [] }).success).toBe(false);
    expect(approveAgentPlanSchema.safeParse({ ...input, taskIds: [taskId, taskId] }).success).toBe(false);
    expect(approveAgentPlanSchema.safeParse({ ...input, approved: true }).success).toBe(false);
    expect(approveAgentPlanSchema.safeParse({ ...input, expectedHash: "" }).success).toBe(false);
    expect(createAgentPlanSchema.safeParse({ mode: "current", token: "model-controlled" }).success).toBe(false);
  });
});
