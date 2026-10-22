import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentActions, agentConversations, agentRuns, documents, tasks, users } from "@/db/schema";
import { callAgentTool } from "@/modules/agent-tools/service";
import type { AgentSource } from "@/modules/agent-tools/types";
import { approveAgentAction, listRunActions, proposeAgentAction, rejectAgentAction } from "@/modules/agent-actions/repository";
import { POST as rejectRoute } from "@/app/api/v1/agent/actions/[id]/reject/route";
import { POST as approveRoute } from "@/app/api/v1/agent/actions/[id]/approve/route";

const browser = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {}, requireUser: vi.fn(async () => ({ id: browser.userId })) }));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, getServerEnv: () => ({ ...actual.getServerEnv(), LIFE_OS_AGENT_OWNER_ID: process.env.LIFE_OS_AGENT_OWNER_ID, LIFE_OS_AGENT_WORKER_SECRET: process.env.LIFE_OS_AGENT_WORKER_SECRET, LIFE_OS_AGENT_CHAT_ENABLED: process.env.LIFE_OS_AGENT_CHAT_ENABLED ?? "false" }) };
});
const ids: string[] = [];
afterEach(async () => { if (ids.length) await getDb().delete(users).where(inArray(users.id, ids.splice(0))); vi.unstubAllEnvs(); });
afterAll(async () => { await getPool().end(); });
async function fixture() {
  const [user, stranger] = await getDb().insert(users).values([{ email: `actions-${randomUUID()}@life-os.local` }, { email: `actions-private-${randomUUID()}@life-os.local` }]).returning();
  ids.push(user.id, stranger.id); browser.userId = user.id;
  vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", user.id); vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", "action-tools-secret-32-characters"); vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "true");
  const [conversation] = await getDb().insert(agentConversations).values({ userId: user.id, title: "검증 대화" }).returning();
  const [run] = await getDb().insert(agentRuns).values({ userId: user.id, requestId: randomUUID(), kind: "chat_turn", conversationId: conversation.id, prompt: "저장 요청", status: "running", context: {}, generation: 1, attempts: 1, workerId: "action-worker", leaseUntil: new Date(Date.now() + 60_000), deadlineAt: new Date(Date.now() + 180_000), expiresAt: new Date(Date.now() + 600_000) }).returning();
  const context = { userId: user.id, runId: run.id, generation: 1, workerId: "action-worker" };
  return { user, stranger, run, context };
}
async function succeed(runId: string, actionIds: string[]) {
  await getDb().update(agentRuns).set({ status: "succeeded", result: { summary: "검토 가능한 제안", recommendations: [], safetyWarnings: [], actionIds }, runtimeBinding: { threadId: "action-thread", turnId: "action-turn" }, finishedAt: new Date(), leaseUntil: null }).where(eq(agentRuns.id, runId));
}
async function source(context: Parameters<typeof callAgentTool>[0], query: string, domain: string) {
  return ((await callAgentTool(context, "search_workspace", { query, domains: [domain] })) as { sources: AgentSource[] }).sources[0];
}
async function contents(userId: string) {
  return { tasks: await getDb().select().from(tasks).where(eq(tasks.userId, userId)), documents: await getDb().select().from(documents).where(eq(documents.userId, userId)) };
}

describe("immutable run-bound browser-approved actions", () => {
  it("aligns eight draft actions with the final result contract and deduplicates at the boundary", async () => {
    const { context, run, user } = await fixture();
    const drafts = [];
    for (let index = 0; index < 8; index++) drafts.push(await proposeAgentAction(context, { kind: "task_create", title: `검토 항목 ${index}` }));
    expect((await proposeAgentAction(context, { kind: "task_create", title: "검토 항목 0" })).id).toBe(drafts[0].id);
    await expect(proposeAgentAction(context, { kind: "task_create", title: "한 답변의 아홉 번째 제안" })).rejects.toMatchObject({ code: "AGENT_ACTION_LIMIT" });
    expect(await listRunActions(user.id, run.id, 1)).toHaveLength(8);
    expect((await contents(user.id)).tasks).toHaveLength(0);
  });
  it("drafts a reviewable knowledge page without writes and applies concurrent/repeated approval exactly once", async () => {
    const { user, context, run } = await fixture();
    const before = await contents(user.id);
    const input = { kind: "knowledge_create", title: "경력 회고", contentMarkdown: "# 성과\n지연 35% 감소\n[원문](/career?tab=profile)" };
    const draft = await proposeAgentAction(context, input);
    expect(await contents(user.id)).toEqual(before);
    expect(draft.payload).toMatchObject({ input, preview: { operation: "create", after: { contentMarkdown: input.contentMarkdown } } });
    expect((await proposeAgentAction(context, input)).actionId).toBe(draft.actionId);
    expect(await listRunActions(user.id, run.id, 1)).toHaveLength(1);
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    await succeed(run.id, [draft.id]);
    const [first, parallel] = await Promise.all([approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash }), approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })]);
    expect(first.application).toEqual(parallel.application);
    expect(await approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).toEqual(first);
    const state = await contents(user.id);
    expect(state.documents).toHaveLength(1);
    expect(state.documents[0].plainText).toContain("지연 35% 감소");
    expect(state.documents[0].plainText).toContain("[원문](/career?tab=profile)");
    expect(first.application.url).toBe(`/knowledge/pages/${state.documents[0].id}`);
  });
  it("creates an inbox task with the same atomic receipt and no direct tool mutation", async () => {
    const { user, context, run } = await fixture();
    const draft = await callAgentTool(context, "propose_action", { kind: "task_create", title: "이력서 검토", notes: "근거 원문 확인" }) as Awaited<ReturnType<typeof proposeAgentAction>>;
    expect((await contents(user.id)).tasks).toHaveLength(0);
    await succeed(run.id, [draft.id]);
    const receipt = await approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash });
    expect((await contents(user.id)).tasks).toMatchObject([{ id: receipt.application.id, status: "inbox", title: "이력서 검토", notes: "근거 원문 확인" }]);
    expect(await approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).toEqual(receipt);
  });
  it("shows before/after replacement and rejects a changed document without applying either mutation or receipt", async () => {
    const { user, context, run } = await fixture();
    const [doc] = await getDb().insert(documents).values({ userId: user.id, title: "기존 문서", slug: randomUUID(), plainText: "기존 본문", body: { version: 1, blocks: [{ type: "paragraph", content: "기존 본문" }] } }).returning();
    const saved = await source(context, "기존", "knowledge");
    const draft = await proposeAgentAction(context, { kind: "knowledge_update", sourceId: saved.sourceId, contentMarkdown: "새 본문" });
    expect(draft.payload).toMatchObject({ preview: { operation: "replace", before: { title: "기존 문서", content: "기존 본문" }, after: { title: "기존 문서", contentMarkdown: "새 본문" } } });
    await succeed(run.id, [draft.id]);
    await getDb().update(documents).set({ plainText: "사용자가 먼저 수정", updatedAt: new Date(doc.updatedAt.getTime() + 1000) }).where(eq(documents.id, doc.id));
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_SOURCE_CHANGED" });
    expect((await contents(user.id)).documents[0].plainText).toBe("사용자가 먼저 수정");
    expect((await getDb().select().from(agentActions).where(eq(agentActions.id, draft.id)))[0]).toMatchObject({ status: "pending", applicationResult: null });
  });
  it("updates a saved document through its domain helper and moves a current task only after approval", async () => {
    const { user, context, run } = await fixture();
    await getDb().insert(documents).values({ userId: user.id, title: "수정 대상", slug: randomUUID(), plainText: "원래" });
    const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "이동 대상", status: "inbox" }).returning();
    const document = await source(context, "수정 대상", "knowledge");
    const savedTask = await source(context, "이동 대상", "tasks");
    const update = await proposeAgentAction(context, { kind: "knowledge_update", sourceId: document.sourceId, title: "수정 완료", contentMarkdown: "# 새 내용\n변경한 본문" });
    const move = await proposeAgentAction(context, { kind: "task_move", sourceId: savedTask.sourceId, plannedOn: null, status: "active" });
    expect((await contents(user.id)).tasks[0].status).toBe("inbox");
    await succeed(run.id, [update.id, move.id]);
    await approveAgentAction(user.id, update.id, { expectedHash: update.payloadHash });
    await approveAgentAction(user.id, move.id, { expectedHash: move.payloadHash });
    const state = await contents(user.id);
    expect(state.documents[0]).toMatchObject({ title: "수정 완료", plainText: "새 내용\n변경한 본문", sourceType: null });
    expect(state.tasks[0]).toMatchObject({ id: task.id, status: "active", plannedOn: null });
  });
  it("rejects changed/deleted tasks, stale generations, failed/cancelled runs and uncited drafts", async () => {
    const { user, context, run } = await fixture();
    const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "원래 작업", status: "inbox" }).returning();
    const saved = await source(context, "원래 작업", "tasks");
    const draft = await proposeAgentAction(context, { kind: "task_move", sourceId: saved.sourceId, plannedOn: null, status: "active" });
    await succeed(run.id, []);
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    await succeed(run.id, [draft.id]);
    await getDb().update(tasks).set({ title: "변경된 작업" }).where(eq(tasks.id, task.id));
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_SOURCE_CHANGED" });
    await getDb().update(tasks).set({ deletedAt: new Date() }).where(eq(tasks.id, task.id));
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    await getDb().update(agentRuns).set({ generation: 2 }).where(eq(agentRuns.id, run.id));
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    for (const status of ["failed", "cancelled"] as const) {
      await getDb().update(agentRuns).set({ generation: 1, status, result: null, runtimeBinding: null }).where(eq(agentRuns.id, run.id));
      await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    }
    expect((await contents(user.id)).tasks[0].status).toBe("inbox");
  });
  it("rejects other owners, payload edits, PAT and cross-origin approvals; rejection cannot later apply", async () => {
    const { user, stranger, context, run } = await fixture();
    const draft = await proposeAgentAction(context, { kind: "task_create", title: "검토 중" });
    await succeed(run.id, [draft.id]);
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: "0".repeat(64) })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", stranger.id);
    await expect(approveAgentAction(stranger.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_NOT_FOUND" });
    vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", user.id);
    const route = (body: object, headers: Record<string, string>) => approveRoute(new Request(`https://life-os.test/api/v1/agent/actions/${draft.id}/approve`, { method: "POST", headers, body: JSON.stringify(body) }), { params: Promise.resolve({ id: draft.id }) });
    expect((await route({ expectedHash: draft.payloadHash }, { origin: "https://life-os.test", authorization: "Bearer token" })).status).toBe(403);
    expect((await route({ expectedHash: draft.payloadHash }, { origin: "https://attacker.test" })).status).toBe(401);
    expect((await route({ expectedHash: draft.payloadHash }, {})).status).toBe(403);
    expect((await route({ expectedHash: draft.payloadHash, title: "edited by model" }, { origin: "https://life-os.test" })).status).toBe(400);
    const rejected = await rejectRoute(new Request(`https://life-os.test/api/v1/agent/actions/${draft.id}/reject`, { method: "POST", headers: { origin: "https://life-os.test", "content-type": "application/json" }, body: JSON.stringify({ expectedHash: draft.payloadHash }) }), { params: Promise.resolve({ id: draft.id }) });
    expect(rejected.status).toBe(200);
    expect(await rejected.json()).toMatchObject({ action: { id: draft.id, status: "rejected", applicationResult: null } });
    expect(await rejectAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).toMatchObject({ status: "rejected" });
    await expect(approveAgentAction(user.id, draft.id, { expectedHash: draft.payloadHash })).rejects.toMatchObject({ code: "AGENT_ACTION_CONFLICT" });
    expect((await contents(user.id)).tasks).toHaveLength(0);
  });
});
