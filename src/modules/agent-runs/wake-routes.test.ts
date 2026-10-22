import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ after: vi.fn(), create: vi.fn(), turn: vi.fn(), claim: vi.fn(), idle: vi.fn(), wake: vi.fn(), config: vi.fn() }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/modules/auth/session", () => ({ AuthenticationError: class extends Error {} }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ APP_URL: "https://life-os.test" }) }));
vi.mock("@/modules/agent-auth/http", () => ({ requireAgentBrowser: async () => ({ id: "owner" }), agentExecutionEnabled: () => true, readAgentBody: (request: Request) => request.text() }));
vi.mock("@/modules/agent-auth/worker", () => ({ authenticateAgentWorker: async () => ({ workerId: "worker", userId: "owner" }) }));
vi.mock("@/modules/agent-auth/run-token", () => ({ signAgentRunToken: () => "test-token" }));
vi.mock("@/modules/agent-runs/repository", () => ({ createAgentRun: mocks.create, listAgentRuns: vi.fn(), claimAgentRun: mocks.claim, isAgentQueueIdle: mocks.idle }));
vi.mock("@/modules/agent-conversations/repository", () => ({ createAgentConversationTurn: mocks.turn }));
vi.mock("@/modules/agent-runs/wake", () => ({ scheduleAgentWorkerWake: mocks.wake, getAgentWorkerWakeConfig: mocks.config, AGENT_IDLE_POLL_MS: 360_000 }));

import { POST as runPost } from "@/app/api/v1/agent/runs/route";
import { POST as turnPost } from "@/app/api/v1/agent/conversations/[id]/turns/route";
import { POST as claimPost } from "@/app/api/internal/agent-worker/route";

const request = (body: object, capable = true) => new Request("https://life-os.test/api", { method: "POST", body: JSON.stringify(body), headers: capable ? { "x-agent-wake-capable": "1" } : {} });
beforeEach(() => {
  vi.resetAllMocks();
  mocks.create.mockResolvedValue({ status: "queued" }); mocks.turn.mockResolvedValue({ status: "queued" });
  mocks.claim.mockResolvedValue(null); mocks.idle.mockResolvedValue(true); mocks.config.mockReturnValue({});
});

describe("durable enqueue and idle wake contract", () => {
  it.each(["digest", "chat"])("wakes only after a committed %s request", async (kind) => {
    const create = kind === "digest" ? mocks.create : mocks.turn;
    create.mockImplementation(async () => { expect(mocks.after).not.toHaveBeenCalled(); return { status: "queued" }; });
    const invoke = () => kind === "digest"
      ? runPost(request({ requestId: randomUUID() }))
      : turnPost(request({ requestId: randomUUID(), prompt: "hello" }), { params: Promise.resolve({ id: randomUUID() }) });
    expect((await invoke()).status).toBe(202);
    expect(mocks.after).toHaveBeenCalledExactlyOnceWith(mocks.wake);
    mocks.after.mockClear();
    create.mockRejectedValue(new Error("transaction rolled back"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await invoke()).status).toBe(500);
    expect(mocks.after).not.toHaveBeenCalled(); log.mockRestore();
  });

  it("keeps completed idempotent replays asleep", async () => {
    mocks.create.mockResolvedValue({ status: "succeeded" });
    expect((await runPost(request({ requestId: randomUUID() }))).status).toBe(202);
    expect(mocks.after).not.toHaveBeenCalled();
  });

  it("grants six-minute sleep only to an idle, connected, capable worker", async () => {
    expect(await (await claimPost(request({ action: "claim", workerId: "worker" }))).json()).toMatchObject({ job: null, idlePollMs: 360_000 });
    mocks.idle.mockResolvedValue(false);
    expect(await (await claimPost(request({ action: "claim", workerId: "worker" }))).json()).toMatchObject({ idlePollMs: 5_000 });
    mocks.idle.mockResolvedValue(true); mocks.config.mockReturnValue(null);
    expect(await (await claimPost(request({ action: "claim", workerId: "worker" }))).json()).toMatchObject({ idlePollMs: 5_000 });
    mocks.config.mockReturnValue({});
    expect(await (await claimPost(request({ action: "claim", workerId: "worker" }, false))).json()).toEqual({ job: null });
  });
});
