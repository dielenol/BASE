import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { POST as mcpPost } from "@/app/api/agent/mcp/route";
import { getDb, getPool } from "@/db/client";
import { agentActions, agentConversations, documents, projects, tasks, thinkingProposals, users, type ThinkingContextSelection } from "@/db/schema";
import { signAgentRunToken } from "@/modules/agent-auth/run-token";
import { createAgentConversation, createAgentConversationTurn, deleteAgentConversation, getAgentConversation, listAgentConversationsPage } from "@/modules/agent-conversations/repository";
import { claimAgentRun, completeAgentRun } from "@/modules/agent-runs/repository";
import { previewThinkingContext } from "@/modules/thinking/context";
import { createThinkingThought } from "@/modules/thinking/repository";

vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {} }));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, getServerEnv: () => ({ ...actual.getServerEnv(), LIFE_OS_AGENT_OWNER_ID: process.env.LIFE_OS_AGENT_OWNER_ID, LIFE_OS_AGENT_WORKER_SECRET: process.env.LIFE_OS_AGENT_WORKER_SECRET, LIFE_OS_AGENT_CHAT_ENABLED: process.env.LIFE_OS_AGENT_CHAT_ENABLED }) };
});
const owners: string[] = [];
const workerId = "thinking-fixture-worker";
afterEach(async () => {
  if (owners.length) await getDb().delete(users).where(inArray(users.id, owners.splice(0)));
  vi.unstubAllEnvs();
});
afterAll(async () => { await getPool().end(); });

async function fixture() {
  const [owner, stranger] = await getDb().insert(users).values([
    { email: `thinking-agent-${randomUUID()}@life-os.local` }, { email: `stranger-${randomUUID()}@life-os.local` },
  ]).returning();
  owners.push(owner.id, stranger.id);
  vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", owner.id);
  vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", "thinking-fixture-secret-32-characters");
  vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "true");
  const [project, foreign] = await getDb().insert(projects).values([
    { userId: owner.id, name: "개인 프로젝트" }, { userId: stranger.id, name: "다른 사용자 프로젝트" },
  ]).returning();
  const thought = await createThinkingThought(owner.id, project.id, { title: "관찰 원문", kind: "note", summary: "고른 요약",
    body: { version: 1, blocks: [{ type: "paragraph", content: "고른 단락\n범위 밖 원문" }] } });
  const ordinary = await createAgentConversation(owner.id);
  const scoped = await createAgentConversation(owner.id, { thinkingProjectId: project.id });
  const selection: ThinkingContextSelection[] = [{ thoughtId: thought.id, revision: thought.revision, mode: "excerpt", excerpt: "고른 단락" }];
  return { owner, project, foreign, thought, ordinary, scoped, selection };
}

describe("project thinking turns on the existing BASE agent", () => {
  it("enforces the project boundary and compares idempotent retries to the original context selection", async () => {
    const { owner, project, foreign, ordinary, scoped, selection } = await fixture();
    await expect(createAgentConversation(owner.id, { thinkingProjectId: foreign.id })).rejects.toMatchObject({ code: "PROJECT_NOT_FOUND" });
    expect((await listAgentConversationsPage(owner.id)).conversations.map(({ id }) => id)).toEqual([ordinary.id]);
    expect((await listAgentConversationsPage(owner.id, undefined, project.id)).conversations.map(({ id }) => id)).toEqual([scoped.id]);
    await expect(getAgentConversation(owner.id, scoped.id)).rejects.toMatchObject({ code: "AGENT_CONVERSATION_NOT_FOUND" });
    await expect(deleteAgentConversation(owner.id, scoped.id)).rejects.toMatchObject({ code: "AGENT_CONVERSATION_NOT_FOUND" });
    const base = { requestId: randomUUID(), prompt: "다른 관점 찾기" };
    await expect(createAgentConversationTurn(owner.id, scoped.id, base)).rejects.toMatchObject({ code: "AGENT_THINKING_SCOPE_MISMATCH" });
    await expect(createAgentConversationTurn(owner.id, ordinary.id, { ...base, thinkingSelection: selection })).rejects.toMatchObject({ code: "AGENT_THINKING_SCOPE_MISMATCH" });
    await expect(createAgentConversationTurn(owner.id, scoped.id, { ...base, thinkingSelection: [{ ...selection[0], revision: "a".repeat(32) }] }))
      .rejects.toMatchObject({ code: "THINKING_CONTEXT_STALE" });
    const run = await createAgentConversationTurn(owner.id, scoped.id, { ...base, thinkingSelection: selection });
    expect(await createAgentConversationTurn(owner.id, scoped.id, { ...base, thinkingSelection: selection })).toMatchObject({ id: run.id });
    await expect(createAgentConversationTurn(owner.id, scoped.id, { ...base, thinkingSelection: [] })).rejects.toMatchObject({ code: "AGENT_REQUEST_REUSED" });
  });

  it("exposes only the thinking tool, commits its draft once and preserves the previewed source after edit and conversation deletion", async () => {
    const { owner, project, thought, scoped, selection } = await fixture();
    const preview = await previewThinkingContext(owner.id, project.id, selection);
    const run = await createAgentConversationTurn(owner.id, scoped.id, { requestId: randomUUID(), prompt: "가설을 제안해줘", thinkingSelection: selection });
    expect(run.context).not.toHaveProperty("sources");
    const claimed = await claimAgentRun(workerId, owner.id);
    expect(claimed).toMatchObject({ id: run.id, context: preview, runtimeThreadId: null, lastCommittedTurnId: null });
    expect(JSON.stringify(claimed?.context)).not.toContain("범위 밖 원문");
    const proposal = { thoughts: [
      { key: "idea-1", title: "새 가설", kind: "question", summary: "", content: "어떤 조건일까?" },
      { key: "idea-2", title: "검토할 결정", kind: "decision", summary: "", content: "먼저 작은 실험을 한다." },
    ], relations: [{ key: "rel-1", from: thought.id, to: "idea-1", kind: "questions" }] };
    const mcp = new Client({ name: "thinking-test", version: "1" });
    const token = signAgentRunToken(claimed!, workerId);
    await mcp.connect(new StreamableHTTPClientTransport(new URL("https://life-os.test/api/agent/mcp"), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: async (url, init) => mcpPost(new Request(String(url), init)),
    }));
    try {
      expect((await mcp.listTools()).tools.map(({ name }) => name)).toEqual(["propose_thinking"]);
      expect(await mcp.callTool({ name: "propose_action", arguments: { kind: "task_create", title: "금지된 작업" } })).toMatchObject({
        isError: true, structuredContent: { error: "AGENT_TOOL_FORBIDDEN" },
      });
      expect(await mcp.callTool({ name: "search_workspace", arguments: { query: "범위 밖" } })).toMatchObject({ isError: true });
      expect(await mcp.callTool({ name: "propose_thinking", arguments: proposal })).toMatchObject({ structuredContent: { thinkingProposal: proposal } });
      expect(await getDb().select().from(thinkingProposals).where(eq(thinkingProposals.userId, owner.id))).toHaveLength(0);
    } finally { await mcp.close(); }

    const generation = claimed!.generation;
    const binding = { threadId: "ephemeral-fixture", turnId: "fixture-turn" };
    const base = { summary: "가설과 결정을 검토할 수 있습니다.", recommendations: [], safetyWarnings: [] };
    await expect(completeAgentRun(workerId, run.id, generation, base, new Date(), binding)).rejects.toMatchObject({ code: "AGENT_INVALID_RESULT" });
    await getDb().update(documents).set({ title: "수정한 원문" }).where(eq(documents.id, thought.id));
    const result = { ...base, thinkingProposal: proposal };
    const complete = await completeAgentRun(workerId, run.id, generation, result, new Date(), binding);
    expect(complete.result?.thinkingProposalId).toBeDefined();
    expect(await completeAgentRun(workerId, run.id, generation, result, new Date(), binding)).toMatchObject({ result: complete.result });
    await expect(completeAgentRun(workerId, run.id, generation, { ...result, summary: "다른 결과" }, new Date(), binding)).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    const [conversation] = await getDb().select().from(agentConversations).where(eq(agentConversations.id, scoped.id));
    expect(conversation).toMatchObject({ runtimeHostId: null, runtimeThreadId: null, lastCommittedTurnId: null });
    await deleteAgentConversation(owner.id, scoped.id, project.id);
    const saved = await getDb().select().from(thinkingProposals).where(eq(thinkingProposals.userId, owner.id));
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ id: complete.result?.thinkingProposalId, status: "pending", payload: proposal, context: preview });
    expect(await getDb().select().from(tasks).where(eq(tasks.userId, owner.id))).toHaveLength(0);
    expect(await getDb().select().from(agentActions).where(eq(agentActions.userId, owner.id))).toHaveLength(0);
  });
});
