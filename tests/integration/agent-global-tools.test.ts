import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentConversations, agentRuns, agentRunSources, careerCases, documents, tasks, users } from "@/db/schema";
import { callAgentTool } from "@/modules/agent-tools/service";
import type { AgentSource } from "@/modules/agent-tools/types";
import { agentSearchDomains } from "@/modules/agent-tools/schemas";
import { listRunSources } from "@/modules/agent-tools/retrieval";

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, getServerEnv: () => ({ ...actual.getServerEnv(), LIFE_OS_AGENT_OWNER_ID: process.env.LIFE_OS_AGENT_OWNER_ID, LIFE_OS_AGENT_WORKER_SECRET: process.env.LIFE_OS_AGENT_WORKER_SECRET, LIFE_OS_AGENT_CHAT_ENABLED: process.env.LIFE_OS_AGENT_CHAT_ENABLED ?? "false" }) };
});
const ids: string[] = [];
afterEach(async () => { if (ids.length) await getDb().delete(users).where(inArray(users.id, ids.splice(0))); vi.unstubAllEnvs(); });
afterAll(async () => { await getPool().end(); });
async function fixture() {
  const [user, stranger] = await getDb().insert(users).values([{ email: `global-tools-${randomUUID()}@life-os.local` }, { email: `global-private-${randomUUID()}@life-os.local` }]).returning();
  ids.push(user.id, stranger.id);
  vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", user.id); vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", "global-tools-secret-32-characters"); vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "true");
  const [conversation] = await getDb().insert(agentConversations).values({ userId: user.id, title: "검증 대화" }).returning();
  const [run] = await getDb().insert(agentRuns).values({ userId: user.id, requestId: randomUUID(), kind: "chat_turn", conversationId: conversation.id, prompt: "경력 질문", status: "running", context: {}, generation: 1, attempts: 1, workerId: "global-worker", leaseUntil: new Date(Date.now() + 60_000), deadlineAt: new Date(Date.now() + 180_000), expiresAt: new Date(Date.now() + 600_000) }).returning();
  return { user, stranger, run, context: { userId: user.id, runId: run.id, generation: 1, workerId: "global-worker" } };
}
async function search(context: Parameters<typeof callAgentTool>[0], query: string, domains: readonly string[]) {
  return await callAgentTool(context, "search_workspace", { query, domains }) as { sources: AgentSource[]; results: AgentSource[]; retrieval: string; truncated: boolean };
}
const careerContent = (solution: string) => ({ title: "중립적인 프로젝트", slug: `case-${randomUUID()}`, summary: "", problem: "", role: "", constraints: "", alternatives: "", solution, outcome: "", lessons: "", technologies: [], evidenceLinks: [], demoUrl: "", repositoryUrl: "", imageIds: [] });

describe("run-bound global lexical retrieval", () => {
  it("finds a relevant career passage beyond the read cap without unrelated domains, other owners or Calendar", async () => {
    const { user, stranger, context, run } = await fixture();
    const [career] = await getDb().insert(careerCases).values({ userId: user.id, content: careerContent(`${"앞부분 ".repeat(5000)}Zephyr 경력의 성과는 지연 35% 감소`) }).returning();
    await getDb().insert(careerCases).values({ userId: stranger.id, content: careerContent("Zephyr private-user evidence") });
    await getDb().insert(tasks).values({ userId: user.id, title: "Zephyr unrelated task" });
    await getDb().insert(documents).values({ userId: user.id, title: "Zephyr unrelated document", slug: randomUUID() });
    const result = await search(context, "Zephyr", ["career"]);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ id: career.id, kind: "career_case", url: `/career?tab=portfolio&caseId=${career.id}` });
    expect(result.sources[0].excerpt).toContain("지연 35% 감소");
    expect(result.sources[0].sourceId).toMatch(/^career_case:.*:[a-f0-9]{64}$/);
    expect(result.retrieval).toBe("lexical_passages");
    expect(JSON.stringify(result)).not.toMatch(/private-user|unrelated|Calendar|accessToken/);
    expect((await getDb().select().from(agentRunSources).where(eq(agentRunSources.runId, run.id))).map(({ sourceId }) => sourceId)).toEqual([result.sources[0].sourceId]);
    const read = await callAgentTool(context, "read_source", { sourceId: result.sources[0].sourceId }) as { content: string; truncated: boolean };
    expect(read.content.length).toBeLessThanOrEqual(16_000);
    expect(read.truncated).toBe(true);
    expect(read.content).toContain("Zephyr 경력의 성과");
  });
  it("keeps distinct immutable passages when different searches match the same long document revision", async () => {
    const { user, context, run } = await fixture();
    const [document] = await getDb().insert(documents).values({ userId: user.id, title: "여러 검색 구절", slug: randomUUID(), plainText: `Alpha initial evidence\n${"중간 내용 ".repeat(4000)}\nBeta later evidence` }).returning();
    const alpha = (await search(context, "Alpha", ["knowledge"])).sources[0];
    const beta = (await search(context, "Beta", ["knowledge"])).sources[0];
    expect(alpha.id).toBe(document.id);
    expect(beta.id).toBe(document.id);
    expect(alpha.revision).toBe(beta.revision);
    expect(alpha.excerpt).toContain("Alpha initial evidence");
    expect(beta.excerpt).toContain("Beta later evidence");
    expect(alpha.sourceId).not.toBe(beta.sourceId);
    expect(alpha.sourceId.length).toBeLessThanOrEqual(220);
    expect(beta.sourceId.length).toBeLessThanOrEqual(220);
    expect((await search(context, "Alpha", ["knowledge"])).sources[0]).toEqual(alpha);
    for (const saved of [alpha, beta]) {
      const read = await callAgentTool(context, "read_source", { sourceId: saved.sourceId }) as { source: AgentSource; content: string; truncated: boolean };
      expect(read.source).toEqual(saved);
      expect(read.content).toContain(saved === alpha ? "Alpha initial evidence" : "Beta later evidence");
      expect(read.content).not.toContain(saved === alpha ? "Beta later evidence" : "Alpha initial evidence");
      expect(read.truncated).toBe(true);
    }
    const manifest = await listRunSources(user.id, run.id, context.generation);
    expect(manifest).toHaveLength(2);
    expect(manifest).toEqual(expect.arrayContaining([alpha, beta]));
    expect((await getDb().select().from(agentRunSources).where(eq(agentRunSources.runId, run.id))).map(({ source }) => source)).toEqual(expect.arrayContaining([alpha, beta]));
  });
  it("keeps all supported domains bounded and excludes trashed documents and tasks", async () => {
    const { user, context } = await fixture();
    await getDb().insert(tasks).values([{ userId: user.id, title: "Needle visible", notes: "자료 본문" }, { userId: user.id, title: "Needle deleted", deletedAt: new Date() }]);
    await getDb().insert(documents).values([{ userId: user.id, title: "Needle note", slug: randomUUID(), plainText: "참고용 본문" }, { userId: user.id, title: "Needle trashed", slug: randomUUID(), deletedAt: new Date() }]);
    const result = await search(context, "Needle", agentSearchDomains);
    expect(result.sources.map(({ title }) => title).sort()).toEqual(["Needle note", "Needle visible"]);
    expect(result.sources.every(({ excerpt }) => excerpt.length <= 900)).toBe(true);
    expect(JSON.stringify(await callAgentTool(context, "read_source", { sourceId: result.sources.find(({ kind }) => kind === "document")!.sourceId }))).toContain("참고용 본문");
    const before = await getDb().select().from(tasks).where(eq(tasks.userId, user.id));
    await search(context, "Needle", ["tasks"]);
    expect(await getDb().select().from(tasks).where(eq(tasks.userId, user.id))).toEqual(before);
  });
  it("refuses unknown, deleted, changed, cross-run and old-generation evidence", async () => {
    const { user, context, run } = await fixture();
    const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "Known evidence" }).returning();
    const result = await search(context, "Known", ["tasks"]);
    const sourceId = result.sources[0].sourceId;
    await expect(callAgentTool(context, "read_source", { sourceId: `task:${randomUUID()}:unknown` })).rejects.toMatchObject({ code: "AGENT_SOURCE_NOT_FOUND" });
    await getDb().update(tasks).set({ title: "Changed evidence" }).where(eq(tasks.id, task.id));
    await expect(callAgentTool(context, "read_source", { sourceId })).rejects.toMatchObject({ code: "AGENT_SOURCE_CHANGED" });
    await getDb().update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, task.id));
    await expect(callAgentTool(context, "read_source", { sourceId })).rejects.toMatchObject({ code: "AGENT_SOURCE_NOT_FOUND" });
    await expect(callAgentTool({ ...context, generation: 2 }, "read_source", { sourceId })).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    await getDb().update(agentRuns).set({ status: "cancelled", cancelRequestedAt: new Date() }).where(eq(agentRuns.id, run.id));
    await expect(search(context, "Known", ["tasks"])).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
  });
  it("preserves legacy integration scope and treats wildcard query text literally", async () => {
    const { user, context } = await fixture();
    await getDb().insert(tasks).values([{ userId: user.id, title: "100%_literal" }, { userId: user.id, title: "100XXliteral" }]);
    const legacy = { userId: user.id, allowedTools: ["search_workspace", "read_source", "propose_action"] };
    await expect(search(legacy, "private", ["career"])).rejects.toMatchObject({ code: "INVALID_AGENT_TOOL_ARGUMENTS" });
    await expect(search(legacy, "private", ["knowledge"])).rejects.toMatchObject({ code: "INVALID_AGENT_TOOL_ARGUMENTS" });
    await expect(callAgentTool(legacy, "read_source", { sourceId: "unknown" })).rejects.toMatchObject({ code: "AGENT_CHAT_RUN_REQUIRED" });
    await expect(callAgentTool(legacy, "propose_action", { kind: "task_create", title: "forbidden" })).rejects.toMatchObject({ code: "AGENT_CHAT_RUN_REQUIRED" });
    const found = await search(context, "%_", ["tasks"]);
    expect(found.sources.map(({ title }) => title)).toEqual(["100%_literal"]);
  });
  it("enforces a forty-source generation budget without persisting overflow", async () => {
    const { user, context, run } = await fixture();
    await getDb().insert(tasks).values(Array.from({ length: 41 }, (_, index) => ({ userId: user.id, title: `${index < 30 ? "Alpha" : "Beta"} ${index}` })));
    await callAgentTool(context, "search_workspace", { query: "Alpha", domains: ["tasks"], limit: 30 });
    await expect(callAgentTool(context, "search_workspace", { query: "Beta", domains: ["tasks"], limit: 30 })).rejects.toMatchObject({ code: "AGENT_SOURCE_LIMIT" });
    expect(await getDb().select().from(agentRunSources).where(eq(agentRunSources.runId, run.id))).toHaveLength(30);
  });
});
