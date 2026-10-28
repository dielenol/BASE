import { createHmac, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentActions, agentConversations, agentEvents, agentRunSources, agentRuns, agentWorkerNonces, externalCalendars, googleConnections, tasks, users } from "@/db/schema";
import { GET as listRoute, POST as createRoute } from "@/app/api/v1/agent/conversations/route";
import { DELETE as deleteRoute, GET as detailRoute } from "@/app/api/v1/agent/conversations/[id]/route";
import { POST as turnsRoute } from "@/app/api/v1/agent/conversations/[id]/turns/route";
import { POST as workerRoute } from "@/app/api/internal/agent-worker/route";
import { createAgentConversation, createAgentConversationTurn, deleteAgentConversation, getAgentConversation, listAgentConversations } from "@/modules/agent-conversations/repository";
import { AGENT_LIMITS, cancelAgentRun, claimAgentRun, completeAgentRun, createAgentRun, failAgentRun, getAgentEvents, listAgentRuns } from "@/modules/agent-runs/repository";
import { recordAgentTaskSources } from "@/modules/agent-tools/retrieval";
import { proposeAgentAction } from "@/modules/agent-actions/repository";

const browser = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/modules/auth/session", () => {
  class AuthenticationError extends Error {}
  return { AuthenticationError, requireUser: vi.fn(async () => {
    if (!browser.userId) throw new AuthenticationError();
    return { id: browser.userId };
  }) };
});
// Preserve real validation/secrets while allowing each isolated fixture and the
// disabled-flag test to represent a separately configured server process.
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, getServerEnv: () => ({ ...actual.getServerEnv(), LIFE_OS_AGENT_OWNER_ID: process.env.LIFE_OS_AGENT_OWNER_ID, LIFE_OS_AGENT_WORKER_SECRET: process.env.LIFE_OS_AGENT_WORKER_SECRET, LIFE_OS_AGENT_WORKER_ID: process.env.LIFE_OS_AGENT_WORKER_ID ?? "base-agent-1", LIFE_OS_AGENT_CHAT_ENABLED: process.env.LIFE_OS_AGENT_CHAT_ENABLED ?? "false" }) };
});
const ids: string[] = [];
const nonces: string[] = [];
const secret = "agent-conversation-worker-secret-32-characters";
const workerId = "conversation-worker";
afterEach(async () => {
  if (nonces.length) await getDb().delete(agentWorkerNonces).where(inArray(agentWorkerNonces.requestId, nonces.splice(0)));
  if (ids.length) await getDb().delete(users).where(inArray(users.id, ids.splice(0)));
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => { await getPool().end(); });
async function fixture() {
  vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", "https://conversation-wake.example.test");
  // Only the external delivery boundary is synthetic: route validation, HMAC,
  // queue transactions and worker nonce/lease handling remain real.
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(String(url)).toBe("https://conversation-wake.example.test/internal/wake");
    expect(init?.method).toBe("POST");
    const raw = String(init?.body);
    expect(JSON.parse(raw)).toEqual({ action: "wake", workerId });
    const headers = new Headers(init?.headers);
    expect(headers.get("x-agent-signature")).toBe(createHmac("sha256", secret)
      .update(`${headers.get("x-agent-timestamp")}\n${headers.get("x-agent-request-id")}\n${raw}`).digest("hex"));
    return Response.json({ wakeProtocol: 2, durable: true }, { status: 202 });
  }));
  const now = new Date();
  const [user, stranger] = await getDb().insert(users).values([{ email: `agent-chat-${randomUUID()}@life-os.local` }, { email: `agent-chat-stranger-${randomUUID()}@life-os.local` }]).returning();
  ids.push(user.id, stranger.id);
  vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", user.id);
  vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", secret);
  vi.stubEnv("LIFE_OS_AGENT_WORKER_ID", workerId);
  vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "true");
  browser.userId = user.id;
  await getDb().insert(googleConnections).values({ userId: user.id, accessTokenEncrypted: "fake-no-http", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  await getDb().insert(externalCalendars).values({ userId: user.id, googleCalendarId: randomUUID(), name: "대화 검증", kind: "life_os", accessRole: "owner", isSelected: true, syncState: "synced", lastSyncedAt: now });
  const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "대화의 근거", status: "active" }).returning();
  const conversation = await createAgentConversation(user.id, { title: "오늘 이어서" }, now);
  return { user, stranger, task, now, conversation };
}
const output = (taskId: string) => ({ summary: "대화 답변", recommendations: [{ taskId, reason: "조회한 근거" }], safetyWarnings: [] });
const request = (path: string, body?: object, headers: Record<string, string> = {}) => new Request(`https://life-os.test${path}`, { method: body ? "POST" : "GET", headers: { ...(body ? { origin: "https://life-os.test", "content-type": "application/json" } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
const deleteRequest = (id: string, headers: Record<string, string> = { origin: "https://life-os.test" }) => new Request(`https://life-os.test/api/v1/agent/conversations/${id}`, { method: "DELETE", headers });
async function control(body: object) {
  const raw = JSON.stringify(body);
  const timestamp = String(Date.now());
  const requestId = randomUUID(); nonces.push(requestId);
  const signature = createHmac("sha256", secret).update(`${timestamp}\n${requestId}\n${raw}`).digest("hex");
  return workerRoute(new Request("https://life-os.test/api/internal/agent-worker", { method: "POST", headers: { "x-agent-wake-protocol": "2", "x-agent-timestamp": timestamp, "x-agent-request-id": requestId, "x-agent-signature": signature }, body: raw }));
}
async function anchor(id: string) { return (await getDb().select().from(agentConversations).where(eq(agentConversations.id, id)))[0]; }

describe("durable scoped conversations and committed runtime anchors", () => {
  it("requires browser authentication, same-origin, a valid UUID and an owned conversation for deletion", async () => {
    const { user, stranger, conversation } = await fixture();
    const params = { params: Promise.resolve({ id: conversation.id }) };
    browser.userId = "";
    expect((await deleteRoute(deleteRequest(conversation.id), params)).status).toBe(401);
    browser.userId = user.id;
    expect((await deleteRoute(deleteRequest(conversation.id, {}), params)).status).toBe(403);
    expect((await deleteRoute(deleteRequest(conversation.id, { origin: "https://foreign.test" }), params)).status).toBe(401);
    expect((await deleteRoute(deleteRequest(conversation.id, { origin: "https://life-os.test", authorization: "Bearer integration-token" }), params)).status).toBe(403);
    expect((await deleteRoute(deleteRequest("invalid"), { params: Promise.resolve({ id: "invalid" }) })).status).toBe(400);
    browser.userId = stranger.id;
    const foreign = await deleteRoute(deleteRequest(conversation.id), params);
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toMatchObject({ error: "AGENT_CONVERSATION_NOT_FOUND" });
    browser.userId = user.id;
    expect((await deleteRoute(deleteRequest(randomUUID()), { params: Promise.resolve({ id: randomUUID() }) })).status).toBe(404);
    vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "false");
    const disabled = await deleteRoute(deleteRequest(conversation.id), params);
    expect(disabled.status).toBe(503);
    expect(await disabled.json()).toMatchObject({ error: "AGENT_CHAT_UNAVAILABLE" });
    expect(await anchor(conversation.id)).toBeDefined();
  });
  it("deletes an idle conversation and cascades its runs, events, sources and drafts without deleting saved data", async () => {
    const { user, conversation, task, now } = await fixture();
    const run = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "삭제할 대화" }, now);
    const claimed = (await claimAgentRun(workerId, user.id, now))!;
    const context = { userId: user.id, runId: run.id, generation: claimed.generation, workerId };
    await recordAgentTaskSources(context, [task.id]);
    const draft = await proposeAgentAction(context, { kind: "task_create", title: "삭제할 제안" });
    await completeAgentRun(workerId, run.id, claimed.generation, { ...output(task.id), actionIds: [draft.id] }, now, { threadId: "delete-thread", turnId: "delete-turn" });
    const other = await createAgentConversation(user.id, { title: "남겨둘 대화" }, now);
    const otherRun = await createAgentConversationTurn(user.id, other.id, { requestId: randomUUID(), prompt: "다른 대화의 진행 중 질문" }, now);
    expect(await getDb().select().from(agentEvents).where(eq(agentEvents.runId, run.id))).not.toHaveLength(0);
    expect(await getDb().select().from(agentRunSources).where(eq(agentRunSources.runId, run.id))).toHaveLength(1);
    expect(await getDb().select().from(agentActions).where(eq(agentActions.runId, run.id))).toHaveLength(1);
    const params = { params: Promise.resolve({ id: conversation.id }) };
    const response = await deleteRoute(deleteRequest(conversation.id), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ deleted: true, id: conversation.id });
    expect(await anchor(conversation.id)).toBeUndefined();
    expect(await getDb().select().from(agentRuns).where(eq(agentRuns.id, run.id))).toEqual([]);
    expect(await getDb().select().from(agentEvents).where(eq(agentEvents.runId, run.id))).toEqual([]);
    expect(await getDb().select().from(agentRunSources).where(eq(agentRunSources.runId, run.id))).toEqual([]);
    expect(await getDb().select().from(agentActions).where(eq(agentActions.runId, run.id))).toEqual([]);
    expect(await getDb().select().from(tasks).where(eq(tasks.id, task.id))).toHaveLength(1);
    expect((await getAgentConversation(user.id, other.id, now)).runs).toMatchObject([{ id: otherRun.id, status: "queued" }]);
    expect((await deleteRoute(deleteRequest(conversation.id), params)).status).toBe(404);
  });
  it.each(["queued", "running"] as const)("rejects deleting a %s turn until cancellation fences its worker", async (status) => {
    const { user, conversation, now, task } = await fixture();
    const run = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "진행 중 질문" }, now);
    const claimed = status === "running" ? (await claimAgentRun(workerId, user.id, now))! : null;
    const params = { params: Promise.resolve({ id: conversation.id }) };
    const response = await deleteRoute(deleteRequest(conversation.id), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "AGENT_CONVERSATION_BUSY", message: "답변을 취소하거나 완료된 후 대화를 삭제해주세요." });
    expect(await anchor(conversation.id)).toBeDefined();
    expect(await getDb().select().from(agentRuns).where(eq(agentRuns.id, run.id))).toMatchObject([{ status }]);
    await cancelAgentRun(user.id, run.id, now);
    expect(await deleteAgentConversation(user.id, conversation.id)).toEqual({ deleted: true, id: conversation.id });
    if (claimed) await expect(completeAgentRun(workerId, run.id, claimed.generation, output(task.id), now, { threadId: "late", turnId: "late" })).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    expect(await anchor(conversation.id)).toBeUndefined();
  });
  it.each(["delete", "send"] as const)("serializes a concurrent delete and new turn when %s acquires the queue lock first", async (first) => {
    const { user, conversation } = await fixture();
    const params = { params: Promise.resolve({ id: conversation.id }) };
    const holder = await getPool().connect();
    let transactionOpen = false;
    const work: Promise<Response>[] = [];
    const deletion = () => deleteRoute(deleteRequest(conversation.id), params);
    const send = () => turnsRoute(request(`/api/v1/agent/conversations/${conversation.id}/turns`, { requestId: randomUUID(), prompt: "동시에 보낸 질문" }), params);
    try {
      await holder.query("begin"); transactionOpen = true;
      await holder.query("select pg_advisory_xact_lock(hashtext('life-os-agent-runs-v1'))");
      const { rows: [{ pid }] } = await holder.query<{ pid: number }>("select pg_backend_pid() as pid");
      const waitForBlocked = (count: number) => vi.waitFor(async () => {
        const { rows: [{ blocked }] } = await getPool().query<{ blocked: number }>("select count(*)::int as blocked from pg_stat_activity where $1 = any(pg_blocking_pids(pid))", [pid]);
        expect(blocked).toBeGreaterThanOrEqual(count);
      }, { timeout: 3000, interval: 10 });
      work.push(first === "delete" ? deletion() : send());
      await waitForBlocked(1);
      work.push(first === "delete" ? send() : deletion());
      await waitForBlocked(2);
      await holder.query("commit"); transactionOpen = false;
      const [firstResponse, secondResponse] = await Promise.all(work);
      if (first === "delete") {
        expect(firstResponse.status).toBe(200);
        expect(secondResponse.status).toBe(404);
        expect(await anchor(conversation.id)).toBeUndefined();
        expect(await getDb().select().from(agentRuns).where(eq(agentRuns.conversationId, conversation.id))).toEqual([]);
      } else {
        expect(firstResponse.status).toBe(202);
        expect(secondResponse.status).toBe(409);
        expect((await getAgentConversation(user.id, conversation.id)).runs).toMatchObject([{ status: "queued" }]);
      }
    } finally {
      if (transactionOpen) await holder.query("rollback");
      holder.release();
      await Promise.allSettled(work);
    }
  });
  it("keeps conversations older than the twentieth entry accessible within the bounded archive", async () => {
    const { user, conversation, now } = await fixture();
    for (let index = 1; index <= 20; index++) await createAgentConversation(user.id, { title: `새 대화 ${index}` }, new Date(now.getTime() + index));
    const conversations = await listAgentConversations(user.id);
    expect(conversations).toHaveLength(21);
    expect(conversations.at(-1)?.id).toBe(conversation.id);
  });
  it("deduplicates matching turns, rejects reused input and allows one active turn per conversation", async () => {
    const { user, conversation, now } = await fixture();
    const input = { requestId: randomUUID(), prompt: "오늘 무엇부터 할까요?" };
    const [first, retry] = await Promise.all([createAgentConversationTurn(user.id, conversation.id, input, now), createAgentConversationTurn(user.id, conversation.id, input, now)]);
    expect(first.id).toBe(retry.id);
    await expect(createAgentConversationTurn(user.id, conversation.id, { ...input, prompt: "다른 입력" }, now)).rejects.toMatchObject({ code: "AGENT_REQUEST_REUSED" });
    const other = await createAgentConversation(user.id, {}, now);
    await expect(createAgentConversationTurn(user.id, other.id, input, now)).rejects.toMatchObject({ code: "AGENT_REQUEST_REUSED" });
    await expect(createAgentRun(user.id, { requestId: input.requestId }, now)).rejects.toMatchObject({ code: "AGENT_REQUEST_REUSED" });
    await expect(createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "다음 질문" }, now)).rejects.toMatchObject({ code: "AGENT_CONVERSATION_BUSY" });
    expect(await listAgentRuns(user.id, now)).toEqual([]);
    expect((await getAgentConversation(user.id, conversation.id, now)).runs).toHaveLength(1);
  });
  it("atomically commits validated output and anchors, replays exact completion and claims the committed fork base", async () => {
    const { user, conversation, task, now } = await fixture();
    const first = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "첫 질문" }, now);
    const claimed = (await claimAgentRun(workerId, user.id, now))!;
    expect(claimed).toMatchObject({ id: first.id, kind: "chat_turn", prompt: "첫 질문", conversationId: conversation.id, runtimeThreadId: null, lastCommittedTurnId: null });
    await recordAgentTaskSources({ userId: user.id, runId: first.id, generation: claimed.generation, workerId }, [task.id]);
    await expect(completeAgentRun(workerId, first.id, claimed.generation, output(task.id), now)).rejects.toMatchObject({ code: "AGENT_INVALID_RUNTIME_BINDING" });
    await expect(completeAgentRun(workerId, first.id, claimed.generation, output(randomUUID()), now, { threadId: "bad-thread", turnId: "bad-turn" })).rejects.toMatchObject({ code: "AGENT_INVALID_RESULT" });
    expect((await anchor(conversation.id)).runtimeThreadId).toBeNull();
    const binding = { threadId: "thread-committed", turnId: "turn-committed" };
    const completed = await completeAgentRun(workerId, first.id, claimed.generation, output(task.id), now, binding);
    expect(completed.status).toBe("succeeded");
    expect(JSON.stringify(completed)).not.toContain("thread-committed");
    expect(await anchor(conversation.id)).toMatchObject({ runtimeHostId: workerId, runtimeThreadId: binding.threadId, lastCommittedTurnId: binding.turnId });
    expect((await completeAgentRun(workerId, first.id, claimed.generation, output(task.id), now, binding)).id).toBe(first.id);
    await expect(completeAgentRun(workerId, first.id, claimed.generation, output(task.id), now, { ...binding, turnId: "different" })).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "두 번째 질문" }, new Date(now.getTime() + 1));
    expect(await claimAgentRun(workerId, user.id, new Date(now.getTime() + 1))).toMatchObject({ runtimeHostId: workerId, runtimeThreadId: binding.threadId, lastCommittedTurnId: binding.turnId });
    expect(JSON.stringify(await getAgentConversation(user.id, conversation.id, now))).not.toContain("thread-committed");
  });
  it("fences cancellation and expired generations without advancing the conversation anchor", async () => {
    const { user, conversation, task, now } = await fixture();
    await getDb().update(agentConversations).set({ runtimeHostId: workerId, runtimeThreadId: "base-thread", lastCommittedTurnId: "base-turn" }).where(eq(agentConversations.id, conversation.id));
    const run = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "취소할 질문" }, now);
    const first = (await claimAgentRun(workerId, user.id, now))!;
    const later = new Date(now.getTime() + AGENT_LIMITS.leaseMs + 1);
    const second = (await claimAgentRun(workerId, user.id, later))!;
    expect(second.generation).toBe(first.generation + 1);
    expect(second.runtimeThreadId).toBe("base-thread");
    await expect(completeAgentRun(workerId, run.id, first.generation, output(task.id), later, { threadId: "stale", turnId: "stale" })).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    await cancelAgentRun(user.id, run.id, later);
    await expect(completeAgentRun(workerId, run.id, second.generation, output(task.id), later, { threadId: "cancelled", turnId: "cancelled" })).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    expect(await anchor(conversation.id)).toMatchObject({ runtimeThreadId: "base-thread", lastCommittedTurnId: "base-turn" });
    const next = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "실패할 질문" }, later);
    const nextClaim = (await claimAgentRun(workerId, user.id, later))!;
    await failAgentRun(workerId, next.id, nextClaim.generation, "invalid_result", later);
    expect(await anchor(conversation.id)).toMatchObject({ runtimeThreadId: "base-thread", lastCommittedTurnId: "base-turn" });
  });
  it("starts a new conversation without another conversation's committed context", async () => {
    const { user, conversation, now } = await fixture();
    await getDb().update(agentConversations).set({ runtimeHostId: workerId, runtimeThreadId: "previous-topic-thread", lastCommittedTurnId: "previous-topic-turn" }).where(eq(agentConversations.id, conversation.id));
    const study = await createAgentConversation(user.id, { title: "새 공부 주제" }, now);
    const studyRun = await createAgentConversationTurn(user.id, study.id, { requestId: randomUUID(), prompt: "BFS와 DFS의 차이를 설명해줘" }, now);
    const claimed = (await claimAgentRun(workerId, user.id, now))!;
    expect(claimed).toMatchObject({ id: studyRun.id, conversationId: study.id, runtimeHostId: null, runtimeThreadId: null, lastCommittedTurnId: null });
    await completeAgentRun(workerId, studyRun.id, claimed.generation, { summary: "공부 질문에 대한 답변", recommendations: [], safetyWarnings: [] }, now, { threadId: "study-thread", turnId: "study-turn" });
    expect(await anchor(study.id)).toMatchObject({ runtimeThreadId: "study-thread", lastCommittedTurnId: "study-turn" });
    expect(await anchor(conversation.id)).toMatchObject({ runtimeThreadId: "previous-topic-thread", lastCommittedTurnId: "previous-topic-turn" });
    await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "이전 이야기를 이어서 해줘" }, now);
    expect(await claimAgentRun(workerId, user.id, now)).toMatchObject({ conversationId: conversation.id, runtimeThreadId: "previous-topic-thread", lastCommittedTurnId: "previous-topic-turn" });
  });
  it("fails an incompatible runtime host without blocking later today work or changing its anchor", async () => {
    const { user, conversation, task, now } = await fixture();
    await getDb().update(agentConversations).set({ runtimeHostId: "other-host", runtimeThreadId: "thread", lastCommittedTurnId: "turn" }).where(eq(agentConversations.id, conversation.id));
    const run = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "이전 대화" }, now);
    const later = new Date(now.getTime() + 1);
    const today = await createAgentRun(user.id, { requestId: randomUUID() }, later);
    const claimed = (await claimAgentRun(workerId, user.id, later))!;
    expect(claimed.id).toBe(today.id);
    expect((await getDb().select().from(agentRuns).where(eq(agentRuns.id, run.id)))[0]).toMatchObject({ status: "failed", errorCode: "runtime_host_mismatch", attempts: 0 });
    expect((await getAgentEvents(user.id, run.id)).map((event) => event.code)).toEqual(["queued", "failed"]);
    expect(await anchor(conversation.id)).toMatchObject({ runtimeHostId: "other-host", runtimeThreadId: "thread", lastCommittedTurnId: "turn" });
    await expect(completeAgentRun(workerId, today.id, claimed.generation, output(task.id), later, { threadId: "invalid", turnId: "invalid" })).rejects.toMatchObject({ code: "AGENT_INVALID_RUNTIME_BINDING" });
  });
  it("enforces browser ownership, same-origin, bearer separation and disabled mutation boundaries", async () => {
    const { user, stranger, conversation, now } = await fixture();
    browser.userId = stranger.id;
    const params = { params: Promise.resolve({ id: conversation.id }) };
    expect((await detailRoute(request(`/api/v1/agent/conversations/${conversation.id}`), params)).status).toBe(404);
    expect((await createRoute(request("/api/v1/agent/conversations", {}))).status).toBe(503);
    browser.userId = user.id;
    expect((await createRoute(request("/api/v1/agent/conversations", {}, { origin: "https://foreign.test" }))).status).toBe(401);
    expect((await listRoute(request("/api/v1/agent/conversations", undefined, { authorization: "Bearer integration-token" }))).status).toBe(403);
    expect((await turnsRoute(request(`/api/v1/agent/conversations/${conversation.id}/turns`, { requestId: randomUUID(), prompt: "질문", runtimeThreadId: "injected" }), params)).status).toBe(400);
    vi.stubEnv("LIFE_OS_AGENT_CHAT_ENABLED", "false");
    expect(await (await listRoute(request("/api/v1/agent/conversations"))).json()).toEqual({ enabled: false, conversations: [], nextCursor: null });
    expect((await createRoute(request("/api/v1/agent/conversations", {}))).status).toBe(503);
    expect((await turnsRoute(request(`/api/v1/agent/conversations/${conversation.id}/turns`, { requestId: randomUUID(), prompt: "질문" }), params)).status).toBe(503);
    expect((await getAgentConversation(user.id, conversation.id, now)).runs).toEqual([]);
    expect((await detailRoute(request(`/api/v1/agent/conversations/${conversation.id}`), params)).status).toBe(200);
  });
  it("accepts only authenticated runtime bindings on the real worker control route", async () => {
    const { user, conversation, task } = await fixture();
    const run = await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "경계 확인" });
    const response = await control({ action: "claim", workerId });
    expect(response.status).toBe(200);
    const { job } = await response.json();
    expect(job.id).toBe(run.id);
    await recordAgentTaskSources({ userId: user.id, runId: run.id, generation: job.generation, workerId }, [task.id]);
    const completion = { action: "complete", workerId, id: run.id, generation: job.generation, result: output(task.id), runtimeBinding: { threadId: "native-thread", turnId: "native-turn" } };
    expect((await control({ ...completion, runtimeBinding: { ...completion.runtimeBinding, hostId: "forged" } })).status).toBe(400);
    expect((await control(completion)).status).toBe(200);
    expect((await control(completion)).status).toBe(200);
    expect(await anchor(conversation.id)).toMatchObject({ runtimeHostId: workerId, runtimeThreadId: "native-thread", lastCommittedTurnId: "native-turn" });
  });
  it("continues beyond twenty turns and the former shared daily count", async () => {
    const { user, conversation, now } = await fixture();
    const old = new Date(now.getTime() - 2 * 86_400_000);
    await getDb().insert(agentRuns).values(Array.from({ length: 20 }, (_, index) => ({ userId: user.id, requestId: randomUUID(), kind: "chat_turn" as const, conversationId: conversation.id, prompt: `지난 메시지 ${index}`, status: "succeeded" as const, result: { summary: "지난 답변", recommendations: [], safetyWarnings: [] }, runtimeBinding: { threadId: "old", turnId: `turn-${index}` }, context: {}, expiresAt: old, createdAt: new Date(old.getTime() + index), updatedAt: old, finishedAt: old })));
    expect((await getAgentConversation(user.id, conversation.id, now)).runs).toHaveLength(20);
    expect((await createAgentConversationTurn(user.id, conversation.id, { requestId: randomUUID(), prompt: "계속 대화" }, now)).status).toBe("queued");
    expect((await getAgentConversation(user.id, conversation.id, now)).runs).toHaveLength(21);
    const other = await createAgentConversation(user.id, {}, now);
    for (let i = 0; i < 12; i++) await createAgentRun(user.id, { requestId: randomUUID() }, now);
    expect((await createAgentConversationTurn(user.id, other.id, { requestId: randomUUID(), prompt: "이어가기" }, now)).status).toBe("queued");
    expect(await getDb().select().from(agentRuns).where(and(eq(agentRuns.userId, user.id), eq(agentRuns.conversationId, other.id)))).toHaveLength(1);
  });
  it("enforces the conversation owner reference at the database boundary", async () => {
    const { user, stranger, conversation, now } = await fixture();
    await expect(getDb().insert(agentRuns).values({ userId: stranger.id, requestId: randomUUID(), kind: "chat_turn", conversationId: conversation.id, prompt: "다른 소유자", context: {}, expiresAt: now })).rejects.toThrow();
    expect(await getDb().select().from(agentRuns).where(eq(agentRuns.userId, stranger.id))).toEqual([]);
    await expect(createAgentConversationTurn(user.id, randomUUID(), { requestId: randomUUID(), prompt: "없는 대화" }, now)).rejects.toMatchObject({ status: 404 });
  });
});
