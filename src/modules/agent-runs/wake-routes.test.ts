import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicHttpError } from "@/lib/errors";

const mocks = vi.hoisted(() => ({ create: vi.fn(), turn: vi.fn(), claim: vi.fn(), idle: vi.fn(), wake: vi.fn(), config: vi.fn(), requireConfig: vi.fn(), authenticate: vi.fn(), verify: vi.fn(), budget: vi.fn(), heartbeat: vi.fn(), run: vi.fn() }));
vi.mock("@/lib/background-budget", () => ({ requireBackgroundBudget: mocks.budget }));
vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {} }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ APP_URL: "https://life-os.test" }) }));
vi.mock("@/modules/agent-auth/http", () => ({ requireAgentBrowser: async () => ({ id: "owner" }), agentExecutionEnabled: () => true, readAgentBody: (request: Request) => request.text() }));
vi.mock("@/modules/agent-auth/worker", () => ({ authenticateAgentWorker: mocks.authenticate, verifyAgentWorkerCredentials: mocks.verify }));
vi.mock("@/modules/agent-auth/run-token", () => ({ signAgentRunToken: () => "test-token" }));
vi.mock("@/modules/agent-runs/repository", () => ({ createAgentRun: mocks.create, listAgentRuns: vi.fn(), claimAgentRun: mocks.claim, isAgentQueueIdle: mocks.idle, heartbeatAgentRun: mocks.heartbeat, getAgentRun: mocks.run }));
vi.mock("@/modules/agent-conversations/repository", () => ({ createAgentConversationTurn: mocks.turn }));
vi.mock("@/modules/agent-runs/wake", () => ({ scheduleAgentWorkerWake: mocks.wake, getAgentWorkerWakeConfig: mocks.config, requireAgentWorkerWakeConfig: mocks.requireConfig, AGENT_IDLE_POLL_MS: 3600000 }));

import { POST as runPost } from "@/app/api/v1/agent/runs/route";
import { POST as turnPost } from "@/app/api/v1/agent/conversations/[id]/turns/route";
import { POST as claimPost } from "@/app/api/internal/agent-worker/route";
const request = (body: object, protocol = "2") => new Request("https://life-os.test/api", { method: "POST", body: JSON.stringify(body), headers: { "x-agent-wake-protocol": protocol } });
beforeEach(() => {
  vi.resetAllMocks(); mocks.create.mockResolvedValue({ id: "run", status: "queued" }); mocks.turn.mockResolvedValue({ id: "run", status: "queued" });
  mocks.claim.mockResolvedValue(null); mocks.idle.mockResolvedValue(true); mocks.config.mockReturnValue({}); mocks.authenticate.mockResolvedValue({ workerId: "worker", userId: "owner" });
});

describe("durable enqueue and idle wake contract", () => {
  it.each(["digest", "chat"])("awaits durable wake ACK before returning 202 for %s", async (kind) => {
    const create = kind === "digest" ? mocks.create : mocks.turn;
    const requestId = randomUUID(); let acknowledge!: () => void;
    mocks.wake.mockImplementation(() => new Promise<void>((resolve) => { acknowledge = resolve; }));
    const invoke = () => kind === "digest" ? runPost(request({ requestId })) : turnPost(request({ requestId, prompt: "hello" }), { params: Promise.resolve({ id: randomUUID() }) });
    let settled = false; const pending = invoke().then((response) => { settled = true; return response; });
    await vi.waitFor(() => expect(mocks.wake).toHaveBeenCalledExactlyOnceWith({ runId: "run", requestId }));
    expect(settled).toBe(false); acknowledge(); expect((await pending).status).toBe(202);
    mocks.wake.mockRejectedValue(new PublicHttpError(503, "AGENT_WAKE_DELIVERY_UNCONFIRMED", "retry", { runId: "run", requestId, delivery: "unconfirmed" }));
    const response = await invoke(); expect(response.status).toBe(503); expect(await response.json()).toMatchObject({ details: { runId: "run", requestId, delivery: "unconfirmed" } });
    expect(create).toHaveBeenCalledTimes(2);
  });
  it("refuses unconfigured new work before creating a database run", async () => {
    mocks.requireConfig.mockImplementation(() => { throw new PublicHttpError(503, "AGENT_WAKE_NOT_CONFIGURED", "not ready"); });
    expect((await runPost(request({ requestId: randomUUID() }))).status).toBe(503); expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each(["digest", "chat"])("returns a deferred %s request with its identity and retry deadline", async (kind) => {
    const requestId = randomUUID();
    mocks.wake.mockRejectedValue(new PublicHttpError(503, "AGENT_WAKE_DEFERRED", "wait", {
      runId: "run", requestId, delivery: "deferred",
    }, 3600));
    const response = kind === "digest" ? await runPost(request({ requestId }))
      : await turnPost(request({ requestId, prompt: "hello" }), { params: Promise.resolve({ id: randomUUID() }) });
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ error: "AGENT_WAKE_DEFERRED", details: { runId: "run", requestId, delivery: "deferred" } });
    expect(kind === "digest" ? mocks.create : mocks.turn).toHaveBeenCalledOnce();
  });
  it("keeps completed idempotent replays asleep", async () => {
    mocks.create.mockResolvedValue({ status: "succeeded" }); expect((await runPost(request({ requestId: randomUUID() }))).status).toBe(202); expect(mocks.wake).not.toHaveBeenCalled();
  });
  it("negotiates one hour idle and thirty second recovery while refusing legacy workers before nonce writes", async () => {
    expect(await (await claimPost(request({ action: "claim", workerId: "worker" }))).json()).toMatchObject({ job: null, wakeProtocol: 2, idlePollMs: 3600000, queueIdle: true });
    mocks.idle.mockResolvedValue(false);
    expect(await (await claimPost(request({ action: "claim", workerId: "worker" }))).json()).toMatchObject({ idlePollMs: 30000, queueIdle: false });
    mocks.authenticate.mockClear();
    expect((await claimPost(request({ action: "claim", workerId: "worker" }, "1"))).status).toBe(426); expect(mocks.authenticate).not.toHaveBeenCalled();
    mocks.config.mockReturnValue(null);
    expect((await claimPost(request({ action: "claim", workerId: "worker" }))).status).toBe(503); expect(mocks.authenticate).not.toHaveBeenCalled();
  });
  it("pauses new work before queue or nonce writes, while allowing an active job to finish", async () => {
    mocks.budget.mockRejectedValue(new PublicHttpError(503, "BACKGROUND_BUDGET_PAUSED", "paused", undefined, 3600));
    const response = await claimPost(request({ action: "claim", workerId: "worker" }));
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(mocks.authenticate).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
    expect((await runPost(request({ requestId: randomUUID() }))).status).toBe(503);
    expect((await turnPost(request({ requestId: randomUUID(), prompt: "hello" }), { params: Promise.resolve({ id: randomUUID() }) })).status).toBe(503);
    expect(mocks.create).not.toHaveBeenCalled(); expect(mocks.turn).not.toHaveBeenCalled(); expect(mocks.wake).not.toHaveBeenCalled();
    mocks.budget.mockClear(); mocks.heartbeat.mockResolvedValue(true);
    expect((await claimPost(request({ action: "heartbeat", workerId: "worker", id: randomUUID(), generation: 1 }))).status).toBe(200);
    expect(mocks.budget).not.toHaveBeenCalled();
    expect(mocks.heartbeat).toHaveBeenCalledOnce();
  });
  it("does not inspect usage for an unauthenticated worker", async () => {
    mocks.verify.mockImplementation(() => { throw new PublicHttpError(401, "INVALID_WORKER", "invalid"); });
    expect((await claimPost(request({ action: "claim", workerId: "worker" }))).status).toBe(401);
    expect(mocks.budget).not.toHaveBeenCalled(); expect(mocks.authenticate).not.toHaveBeenCalled();
  });
  it("turns wrapped PostgreSQL quota exhaustion into an hourly Retry-After", async () => {
    mocks.authenticate.mockRejectedValue(new Error("query failed", { cause: { code: "53000" } }));
    const response = await claimPost(request({ action: "claim", workerId: "worker" }));
    expect(response.status).toBe(503); expect(response.headers.get("retry-after")).toBe("3600"); expect(mocks.claim).not.toHaveBeenCalled();
  });
});
