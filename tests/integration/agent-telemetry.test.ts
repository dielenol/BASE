import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentConversations, agentRuns, agentWorkerNonces, documents, tasks, users, type AgentProgress } from "@/db/schema";
import { GET as streamRun } from "@/app/api/v1/agent/runs/[id]/stream/route";
import { decodeAgentCursor } from "@/modules/agent-conversations/cursor";
import { createAgentConversation, getAgentConversation, listAgentConversationsPage } from "@/modules/agent-conversations/repository";
import { AGENT_LIMITS, cancelAgentRun, claimAgentRun, completeAgentRun, createAgentChatTurn, failAgentRun, getAgentRun, isThinkingAgentContext, updateAgentProgress } from "@/modules/agent-runs/repository";
import { POST as controlPost } from "@/app/api/internal/agent-worker/route";
import { POST as mcpPost } from "@/app/api/agent/mcp/route";
import { POST as approvePost } from "@/app/api/v1/agent/actions/[id]/approve/route";
import { createControlClient } from "../../apps/life-os-agent-worker/src/control-client";
import { callAgentTool } from "@/modules/agent-tools/service";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {}, requireUser: vi.fn(async () => ({ id: session.userId })) }));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, getServerEnv: () => ({ ...actual.getServerEnv(), LIFE_OS_AGENT_OWNER_ID: process.env.LIFE_OS_AGENT_OWNER_ID, LIFE_OS_AGENT_WORKER_SECRET: process.env.LIFE_OS_AGENT_WORKER_SECRET, LIFE_OS_AGENT_WORKER_ID: worker, LIFE_OS_AGENT_CHAT_ENABLED: process.env.LIFE_OS_AGENT_CHAT_ENABLED }) };
});

const ids: string[] = [];
const nonces: string[] = [];
const worker = "telemetry-fixture";
const answer = { summary: "일반 질문에도 답할 수 있습니다.", recommendations: [], safetyWarnings: [] };
function progress(revision: number): AgentProgress {
  return { revision, phase: "drafting", draftText: "검토하고 있습니다.", telemetry: {
    model: "fixture-model", reasoningEffort: "high", startedAt: "2026-10-22T01:00:00.000Z", finishedAt: null, elapsedMs: 1500,
    usage: { inputTokens: 100, cachedInputTokens: 60, outputTokens: 20, reasoningOutputTokens: 5, totalTokens: 120 }, usageScope: "turn",
    rateLimits: { observedAt: "2026-10-22T01:00:00.000Z", windows: [{ id: "codex-primary", usedPercent: 25, windowMinutes: 300, resetsAt: "2026-10-22T05:00:00.000Z" }] },
  } };
}
async function fixture() {
  const [user, stranger] = await getDb().insert(users).values([{ email: `agent-telemetry-${randomUUID()}@life-os.local` }, { email: `agent-telemetry-other-${randomUUID()}@life-os.local` }]).returning();
  ids.push(user.id, stranger.id);
  session.userId = user.id;
  vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", user.id);
  vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", "telemetry-worker-synthetic-secret-32-characters");
  vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "true");
  vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", "https://telemetry-wake.example.test");
  vi.stubEnv("LIFE_OS_AGENT_WORKER_ID", worker);
  const conversation = await createAgentConversation(user.id);
  const run = await createAgentChatTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "이직 준비는 어디부터 시작할까요?" });
  const job = (await claimAgentRun(worker, user.id))!;
  return { user, stranger, conversation, run, job };
}
afterEach(async () => {
  if (nonces.length) await getDb().delete(agentWorkerNonces).where(inArray(agentWorkerNonces.requestId, nonces.splice(0)));
  if (ids.length) await getDb().delete(users).where(inArray(users.id, ids.splice(0)));
  vi.unstubAllEnvs();
});
afterAll(async () => { await getPool().end(); });

describe("global chat progress, telemetry and unlimited paged history", () => {
  it.each(["list_tasks", "get_today_context"])("records returned task evidence from %s so recommendations can commit without extra searches", async (tool) => {
    const { user, run, job } = await fixture();
    const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "오늘의 검증 근거", status: "active" }).returning();
    const response = await callAgentTool({ userId: user.id, runId: run.id, generation: job.generation, workerId: worker }, tool, {});
    const sources = (response as { sources: Array<{ sourceId: string; id: string }> }).sources;
    expect(sources.some((source) => source.id === task.id)).toBe(true);
    const completed = await completeAgentRun(worker, run.id, job.generation, { ...answer, sourceIds: sources.map(({ sourceId }) => sourceId), recommendations: [{ taskId: task.id, reason: "방금 조회한 작업" }] }, new Date(), { threadId: "task-read", turnId: "one" });
    expect(completed.status).toBe("succeeded");
    expect(completed.sources.some((source) => source.id === task.id)).toBe(true);
  });
  it("keeps task read responses bounded even when thirty Korean note passages are long", async () => {
    const { user, run, job } = await fixture();
    await getDb().insert(tasks).values(Array.from({ length: 30 }, (_, index) => ({ userId: user.id, title: `이직 검토 ${index}`, notes: "긴 근거 문장 ".repeat(500), status: "active" as const })));
    const result = await callAgentTool({ userId: user.id, runId: run.id, generation: job.generation, workerId: worker }, "list_tasks", { limit: 50 });
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(65_536);
    expect((result as { sources: unknown[] }).sources).toHaveLength(30);
  });
  it("connects signed worker requests through run-scoped MCP retrieval and drafts to reviewed browser application", async () => {
    const { user, run, conversation } = await fixture();
    await cancelAgentRun(user.id, run.id);
    const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "이직 캠페인", status: "active" }).returning();
    const queued = await createAgentChatTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "이직 자료를 찾아 지식으로 정리해줘" });
    const control = createControlClient({ baseUrl: "https://life-os.test", workerId: worker, port: 3003, authMode: "chatgpt", codexHome: "/tmp/synthetic-unused-codex", secret: process.env.LIFE_OS_AGENT_WORKER_SECRET! }, async (url, init) => {
      nonces.push(new Headers(init?.headers).get("x-agent-request-id")!);
      return controlPost(new Request(String(url), init));
    });
    const job = (await control.claim())!;
    expect(job.id).toBe(queued.id);
    const mcp = new Client({ name: "global-assistant-flow-test", version: "1" });
    await mcp.connect(new StreamableHTTPClientTransport(new URL(job.mcpUrl), { requestInit: { headers: { authorization: `Bearer ${job.toolToken}` } }, fetch: async (url, init) => mcpPost(new Request(String(url), init)) }));
    try {
      expect((await mcp.listTools()).tools.map(({ name }) => name)).toContain("propose_action");
      const retrieved = await mcp.callTool({ name: "search_workspace", arguments: { query: "이직", domains: ["tasks"] } });
      expect(retrieved.isError).not.toBe(true);
      const sources = (retrieved.structuredContent as { sources: Array<{ sourceId: string; id: string }> }).sources;
      expect(sources[0].id).toBe(task.id);
      const contentMarkdown = "이직 ".repeat(3000);
      expect(Buffer.byteLength(contentMarkdown)).toBeGreaterThan(16_384);
      const draft = await mcp.callTool({ name: "propose_action", arguments: { kind: "knowledge_create", title: "이직 준비 정리", contentMarkdown } });
      expect(draft.isError).not.toBe(true);
      const action = draft.structuredContent as { actionId: string; payloadHash: string };
      expect(await getDb().select({ id: documents.id }).from(documents).where(eq(documents.userId, user.id))).toEqual([]);
      await control.progress!(job, progress(1));
      await control.complete(job, { ...answer, sourceIds: [sources[0].sourceId], actionIds: [action.actionId] }, { threadId: "fixture-global", turnId: "one", usageTotal: progress(2).telemetry.usage }, progress(2));
      const completed = await getAgentRun(user.id, queued.id);
      expect(completed.sources[0].id).toBe(task.id);
      expect(completed.actions[0].status).toBe("pending");
      expect(completed.progress?.revision).toBe(2);
      const approved = await approvePost(new Request(`https://life-os.test/api/v1/agent/actions/${action.actionId}/approve`, { method: "POST", headers: { origin: "https://life-os.test", "content-type": "application/json" }, body: JSON.stringify({ expectedHash: action.payloadHash }) }), { params: Promise.resolve({ id: action.actionId }) });
      expect(approved.status).toBe(200);
      expect((await approved.json()).action.status).toBe("applied");
      expect(await getDb().select({ title: documents.title }).from(documents).where(eq(documents.userId, user.id))).toEqual([{ title: "이직 준비 정리" }]);
      expect((await getAgentRun(user.id, queued.id)).actions[0].status).toBe("applied");
    } finally { await mcp.close(); }
  });
  it("creates a context-light chat without any Calendar connection and completes without Today tools", async () => {
    const { user, run, job } = await fixture();
    if (isThinkingAgentContext(job.context)) throw new Error("Expected ordinary chat context.");
    expect(job.context.tasks).toEqual([]);
    expect(job.context.events).toEqual([]);
    const completed = await completeAgentRun(worker, run.id, job.generation, answer, new Date(), { threadId: "first", turnId: "one" });
    expect(completed.status).toBe("succeeded");
    expect(completed.progress).toBeNull();
    expect((await getAgentRun(user.id, run.id)).result).toEqual(answer);
  });

  it.each(["large progress", "large draft collection"])("keeps the worker completion transport bounded with %s", async (scenario) => {
    const { user, run, job } = await fixture();
    const actionIds: string[] = [];
    if (scenario === "large draft collection") {
      for (let index = 0; index < 8; index++) {
        const draft = await callAgentTool({ userId: user.id, runId: run.id, generation: job.generation, workerId: worker }, "propose_action", { kind: "knowledge_create", title: `승인 대기 ${index}`, contentMarkdown: "가".repeat(7600) });
        actionIds.push((draft as { actionId: string }).actionId);
      }
    }
    const snapshot = progress(2);
    const result = scenario === "large progress" ? { summary: "가".repeat(4000), recommendations: [], safetyWarnings: Array.from({ length: 10 }, () => "나".repeat(1000)) } : answer;
    snapshot.draftText = result.summary;
    if (scenario === "large progress") snapshot.telemetry.rateLimits!.windows = Array.from({ length: 64 }, (_, index) => ({ id: `codex-${index}-` + "a".repeat(175), usedPercent: 25, windowMinutes: 300, resetsAt: "2026-10-22T05:00:00.000Z" }));
    let requestBytes = 0;
    let responseBytes = 0;
    let responseKeys: string[] = [];
    const control = createControlClient({ baseUrl: "https://life-os.test", workerId: worker, port: 3003, authMode: "chatgpt", codexHome: "/tmp/synthetic-unused-codex", secret: process.env.LIFE_OS_AGENT_WORKER_SECRET! }, async (url, init) => {
      nonces.push(new Headers(init?.headers).get("x-agent-request-id")!);
      requestBytes = Buffer.byteLength(String(init?.body));
      const response = await controlPost(new Request(String(url), init));
      const text = await response.clone().text();
      responseBytes = Buffer.byteLength(text);
      responseKeys = Object.keys(JSON.parse(text).run ?? {});
      return response;
    });
    await control.complete({ ...job, mcpUrl: "https://life-os.test/api/agent/mcp", toolToken: "unused-fixture-token" }, { ...result, actionIds }, { threadId: "bounded-completion", turnId: "one" }, snapshot);
    expect(requestBytes).toBeLessThan(262_144);
    if (scenario === "large progress") expect(requestBytes).toBeGreaterThan(70_000);
    expect(responseBytes).toBeLessThan(1024);
    expect(responseKeys.sort()).toEqual(["generation", "id", "status"]);
    const completed = await getAgentRun(user.id, run.id);
    expect(completed.status).toBe("succeeded");
    if (actionIds.length) {
      expect(Buffer.byteLength(JSON.stringify(completed))).toBeGreaterThan(262_144);
      expect(completed.actions).toHaveLength(8);
      expect(await getDb().select({ id: documents.id }).from(documents).where(eq(documents.userId, user.id))).toEqual([]);
    }
  });

  it("persists monotonic snapshots, rejects stale generations and commits usage with the conversation anchor", async () => {
    const { user, run, job, conversation } = await fixture();
    const defaults = progress(2);
    defaults.telemetry.reasoningEffort = null;
    defaults.telemetry.defaultReasoningEffort = "medium";
    expect(await updateAgentProgress(worker, run.id, job.generation, defaults)).toEqual({ accepted: true });
    expect(await updateAgentProgress(worker, run.id, job.generation, { ...progress(1), draftText: "오래된 초안" })).toEqual({ accepted: false });
    await expect(updateAgentProgress(worker, run.id, job.generation + 1, progress(3))).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    expect((await getAgentRun(user.id, run.id)).progress?.draftText).toBe("검토하고 있습니다.");
    expect((await getAgentRun(user.id, run.id)).progress?.telemetry).toMatchObject({ reasoningEffort: null, defaultReasoningEffort: "medium" });
    await expect(completeAgentRun(worker, run.id, job.generation, { ...answer, sourceIds: ["document:unobserved:revision"] }, new Date(), { threadId: "forged", turnId: "one" })).rejects.toMatchObject({ code: "AGENT_INVALID_EVIDENCE" });
    expect((await getDb().select().from(agentConversations).where(eq(agentConversations.id, conversation.id)))[0].runtimeThreadId).toBeNull();
    const usageTotal = progress(3).telemetry.usage;
    const completed = await completeAgentRun(worker, run.id, job.generation, answer, new Date(), { threadId: "committed", turnId: "one", usageTotal }, progress(3));
    expect(completed.progress?.revision).toBe(3);
    expect(completed.progress?.telemetry.usage.totalTokens).toBe(120);
    expect(completed.progress?.telemetry.reasoningEffort).toBe("high");
    expect(completed.progress?.telemetry.defaultReasoningEffort).toBeUndefined();
    expect(JSON.stringify(completed)).not.toContain("committed");
    await createAgentChatTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "다음 질문" });
    const next = (await claimAgentRun(worker, user.id))!;
    expect(next.runtimeUsageBaseline).toEqual(usageTotal);
    expect(next.runtimeThreadId).toBe("committed");
  });

  it("keeps cancellation terminal while accepting final consumption and fences later drafts", async () => {
    const { user, run, job } = await fixture();
    await updateAgentProgress(worker, run.id, job.generation, progress(1));
    await cancelAgentRun(user.id, run.id);
    await expect(updateAgentProgress(worker, run.id, job.generation, progress(2))).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    const stopped = await failAgentRun(worker, run.id, job.generation, "worker_shutdown", new Date(), { ...progress(3), draftText: "승인되지 않은 늦은 답변" });
    expect(stopped.status).toBe("cancelled");
    expect(stopped.result).toBeNull();
    expect(stopped.progress?.draftText).toBe("검토하고 있습니다.");
    expect(stopped.progress?.revision).toBe(3);
  });

  it("resets progress for a retried attempt and rejects telemetry from the earlier attempt", async () => {
    const { user, run, job } = await fixture();
    const now = new Date();
    await updateAgentProgress(worker, run.id, job.generation, progress(5), now);
    const later = new Date(now.getTime() + AGENT_LIMITS.leaseMs + 1);
    const next = (await claimAgentRun(worker, user.id, later))!;
    expect(next.generation).toBe(job.generation + 1);
    expect((await getAgentRun(user.id, run.id, later)).progress).toBeNull();
    await expect(updateAgentProgress(worker, run.id, job.generation, progress(6), later)).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
  });

  it("streams persisted snapshots with user ownership and releases the reader on cancellation", async () => {
    const { user, stranger, run, job } = await fixture();
    await updateAgentProgress(worker, run.id, job.generation, progress(1));
    const controller = new AbortController();
    const response = await streamRun(new Request(`https://life-os.test/api/v1/agent/runs/${run.id}/stream`, { signal: controller.signal }), { params: Promise.resolve({ id: run.id }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const reader = response.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toContain("event: run");
    expect(first).toContain('"model":"fixture-model"');
    expect(first).not.toContain("runtimeUsageBaseline");
    controller.abort();
    await reader.cancel();
    reader.releaseLock();
    session.userId = stranger.id;
    expect((await streamRun(new Request(`https://life-os.test/api/v1/agent/runs/${run.id}/stream`), { params: Promise.resolve({ id: run.id }) })).status).toBe(404);
    session.userId = user.id;
  });

  it("pages over forty turns and creates beyond one hundred stored conversations without truncating older history", async () => {
    const { user, run, conversation } = await fixture();
    await cancelAgentRun(user.id, run.id);
    const at = new Date(Date.now() - 100_000);
    await getDb().insert(agentRuns).values(Array.from({ length: 44 }, (_, index) => ({ userId: user.id, requestId: randomUUID(), kind: "chat_turn" as const, conversationId: conversation.id, prompt: `과거 질문 ${index}`, status: "cancelled" as const, context: {}, expiresAt: at, createdAt: new Date(at.getTime() + index), finishedAt: at })));
    const latest = await getAgentConversation(user.id, conversation.id);
    expect(latest.runs).toHaveLength(40);
    expect(latest.runs.at(-1)?.id).toBe(run.id);
    const older = await getAgentConversation(user.id, conversation.id, new Date(), decodeAgentCursor(latest.olderCursor));
    expect(older.runs).toHaveLength(5);
    expect(older.olderCursor).toBeNull();
    expect(new Set([...older.runs, ...latest.runs].map((row) => row.id)).size).toBe(45);
    await getDb().insert(agentConversations).values(Array.from({ length: 101 }, (_, index) => ({ userId: user.id, title: `보관 대화 ${index}`, createdAt: at, updatedAt: new Date(at.getTime() + index) })));
    const newest = await createAgentConversation(user.id, { title: "계속 생성" });
    let page = await listAgentConversationsPage(user.id);
    const collected = [...page.conversations];
    expect(collected[0].id).toBe(newest.id);
    while (page.nextCursor) {
      page = await listAgentConversationsPage(user.id, decodeAgentCursor(page.nextCursor));
      collected.push(...page.conversations);
    }
    expect(new Set(collected.map((row) => row.id)).size).toBe(103);
    expect(() => decodeAgentCursor("malformed")).toThrow();
  });
});
