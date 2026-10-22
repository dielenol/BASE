import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "./registry";
import { agentToolSchemas } from "./schemas";

describe("agent tool contracts", () => {
  it("publishes bounded tools with closed schemas and no approval authority", () => {
    expect(AGENT_TOOLS.map(({ name }) => name)).toEqual(["get_today_context", "list_tasks", "list_goals", "search_workspace", "propose_plan", "read_source", "propose_action"]);
    for (const tool of AGENT_TOOLS) {
      expect(tool.annotations.readOnlyHint).toBe(tool.name !== "propose_action");
      if (tool.name !== "propose_action") expect(tool.inputSchema.additionalProperties).toBe(false);
      else for (const variant of tool.inputSchema.oneOf as Array<{ additionalProperties: boolean }>) expect(variant.additionalProperties).toBe(false);
      expect(JSON.stringify(tool.inputSchema)).not.toContain('"userId"');
      expect(JSON.stringify(tool.inputSchema)).not.toContain('"approved"');
    }
  });
  it("rejects identity injection, invalid ranges, excess pages and unsupported domains", () => {
    for (const schema of Object.values(agentToolSchemas)) expect(schema.safeParse({ userId: "model-choice" }).success).toBe(false);
    const schema = agentToolSchemas.list_tasks;
    expect(schema.safeParse({ from: "2026-10-01", to: "2026-10-31", limit: 50 }).success).toBe(true);
    expect(schema.safeParse({ from: "2026-10-01", to: "2026-11-01" }).success).toBe(false);
    expect(schema.safeParse({ from: "2026-10-01" }).success).toBe(false);
    expect(schema.safeParse({ from: "2026-10-02", to: "2026-10-01" }).success).toBe(false);
    expect(schema.safeParse({ offset: 1001 }).success).toBe(false);
    expect(schema.safeParse({ limit: 51 }).success).toBe(false);
    expect(agentToolSchemas.search_workspace.safeParse({ query: "bank", domains: ["secrets"] }).success).toBe(false);
  });
  it("permits at most three distinct grounded recommendations without approval fields", () => {
    const first = { taskId: "00000000-0000-4000-8000-000000000001", reason: "오늘 마감" };
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [] }).success).toBe(true);
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [first] }).success).toBe(true);
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [first, first] }).success).toBe(false);
    expect(agentToolSchemas.propose_plan.safeParse({ recommendations: [first], approved: true }).success).toBe(false);
  });
});

describe("approved action draft contracts", () => {
  it("accepts only the four bounded draft operations without mutation controls", () => {
    const schema = agentToolSchemas.propose_action;
    expect(schema.safeParse({ kind: "knowledge_create", title: "근거 정리", contentMarkdown: "# 제목\n본문" }).success).toBe(true);
    expect(schema.safeParse({ kind: "task_create", title: "확인하기" }).data).toMatchObject({ status: "inbox" });
    expect(schema.safeParse({ kind: "task_move", sourceId: "task:record:revision", plannedOn: "2026-02-30" }).success).toBe(false);
    expect(schema.safeParse({ kind: "knowledge_update", sourceId: "known", contentMarkdown: "본문", approved: true }).success).toBe(false);
    expect(schema.safeParse({ kind: "task_move", sourceId: "known", plannedOn: null, status: "done" }).success).toBe(false);
    expect(schema.safeParse({ kind: "task_delete", sourceId: "known" }).success).toBe(false);
    expect(schema.safeParse({ kind: "knowledge_create", title: "제목", contentMarkdown: "가".repeat(20_001) }).success).toBe(false);
  });
});
