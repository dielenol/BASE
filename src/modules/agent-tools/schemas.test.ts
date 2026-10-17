import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "./registry";
import { agentToolSchemas } from "./schemas";

describe("agent tool contracts", () => {
  it("publishes exactly the five bounded read-only tools with closed schemas", () => {
    expect(AGENT_TOOLS.map(({ name }) => name)).toEqual(["get_today_context", "list_tasks", "list_goals", "search_workspace", "propose_plan"]);
    for (const tool of AGENT_TOOLS) {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.inputSchema.additionalProperties).toBe(false);
      expect(JSON.stringify(tool.inputSchema)).not.toContain('"userId"');
      expect(JSON.stringify(tool.inputSchema)).not.toContain('"approved"');
    }
  });
  it("rejects identity injection, invalid ranges, excess pages and private search domains", () => {
    for (const schema of Object.values(agentToolSchemas)) expect(schema.safeParse({ userId: "model-choice" }).success).toBe(false);
    const schema = agentToolSchemas.list_tasks;
    expect(schema.safeParse({ from: "2026-10-01", to: "2026-10-31", limit: 50 }).success).toBe(true);
    expect(schema.safeParse({ from: "2026-10-01", to: "2026-11-01" }).success).toBe(false);
    expect(schema.safeParse({ from: "2026-10-01" }).success).toBe(false);
    expect(schema.safeParse({ from: "2026-10-02", to: "2026-10-01" }).success).toBe(false);
    expect(schema.safeParse({ offset: 1001 }).success).toBe(false);
    expect(schema.safeParse({ limit: 51 }).success).toBe(false);
    expect(agentToolSchemas.search_workspace.safeParse({ query: "bank", domains: ["ledger"] }).success).toBe(false);
  });
  it("permits at most three distinct grounded recommendations without approval fields", () => {
    const first = { taskId: "00000000-0000-4000-8000-000000000001", reason: "오늘 마감" };
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [] }).success).toBe(true);
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [first] }).success).toBe(true);
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [first, first] }).success).toBe(false);
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [first], approved: true }).success).toBe(false);
  });
});
