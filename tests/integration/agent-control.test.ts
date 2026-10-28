import { createHmac, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentRuns, agentWorkerNonces, externalCalendars, googleConnections, tasks, users } from "@/db/schema";
import { POST as workerPost } from "@/app/api/internal/agent-worker/route";
import { POST as mcpPost } from "@/app/api/agent/mcp/route";
import { cancelAgentRun, createAgentRun, getAgentEvents, getAgentRun } from "@/modules/agent-runs/repository";
import { createControlClient } from "../../apps/life-os-agent-worker/src/control-client";

// Only browser session resolution is mocked: this suite uses worker HMAC and
// run bearer authentication, not a browser session or model inference.
vi.mock("@/modules/auth/session", () => ({
  AuthenticationError: class extends Error {},
  requireUser: vi.fn(() => { throw new Error("Unexpected browser session resolution"); }),
}));

const workerId = "control-test-worker";
const secret = "control-test-worker-secret-32-characters";
const userIds: string[] = [];
const nonces: string[] = [];
const output = (taskId: string) => ({ summary: "검증 결과", recommendations: [{ taskId, reason: "조회한 작업" }], safetyWarnings: [] });
type Job = { id: string; generation: number; toolToken: string; mcpUrl: string; context: Record<string, unknown> };
let primary: { user: typeof users.$inferSelect; task: typeof tasks.$inferSelect } | undefined;

async function fixture(foreign = false) {
  vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", "https://agent.example.test");
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("External HTTP is forbidden in control integration tests"); }));
  if (!foreign && primary) return primary;
  const [user] = await getDb().insert(users).values({ email: `agent-control-${randomUUID()}@life-os.local` }).returning();
  userIds.push(user.id);
  await getDb().insert(googleConnections).values({ userId: user.id, accessTokenEncrypted: "fake-no-external-http", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  await getDb().insert(externalCalendars).values({ userId: user.id, googleCalendarId: randomUUID(), name: "Control fixture", kind: "life_os", accessRole: "owner", isSelected: true, syncState: "synced", lastSyncedAt: new Date() });
  const [task] = await getDb().insert(tasks).values({ userId: user.id, title: "저장 시점 작업", status: "active" }).returning();
  if (!foreign) {
    primary = { user, task };
    vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", user.id);
    vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", secret);
    vi.stubEnv("LIFE_OS_AGENT_WORKER_ID", workerId);
  }
  return { user, task };
}
function signed(input: object) {
  const raw = JSON.stringify(input);
  const timestamp = String(Date.now());
  const requestId = randomUUID(); nonces.push(requestId);
  const signature = createHmac("sha256", secret).update(`${timestamp}\n${requestId}\n${raw}`).digest("hex");
  return () => new Request("https://life-os.test/api/internal/agent-worker", { method: "POST", headers: { "x-agent-wake-protocol": "2", "x-agent-timestamp": timestamp, "x-agent-request-id": requestId, "x-agent-signature": signature }, body: raw });
}
const send = (input: object) => workerPost(signed(input)());
async function claim(): Promise<Job> {
  const response = await send({ action: "claim", workerId });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  const { job } = await response.json();
  expect(Boolean(job)).toBe(true);
  return job;
}
async function clientFor(job: Job) {
  const client = new Client({ name: "control-integration", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(job.mcpUrl), {
    requestInit: { headers: { authorization: `Bearer ${job.toolToken}` } },
    fetch: async (url, init) => mcpPost(new Request(String(url), init)),
  }));
  return client;
}
afterEach(async () => {
  try {
    if (nonces.length) await getDb().delete(agentWorkerNonces).where(inArray(agentWorkerNonces.requestId, nonces.splice(0)));
    if (userIds.length) {
      await getDb().delete(agentRuns).where(inArray(agentRuns.userId, userIds));
      await getDb().update(externalCalendars).set({ lastSyncedAt: new Date() }).where(inArray(externalCalendars.userId, userIds));
    }
    expect(fetch).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});
afterAll(async () => {
  try { if (userIds.length) await getDb().delete(users).where(inArray(users.id, userIds)); }
  finally { vi.unstubAllEnvs(); await getPool().end(); }
});

describe("actual worker route → MCP → durable completion", () => {
  it("offers idle sleep only when the durable queue has no running lease", async () => {
    const { user } = await fixture();
    vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", "https://agent.example.test");
    const check = async () => {
      const request = signed({ action: "claim", workerId })();
      const response = await workerPost(request);
      expect(response.status).toBe(200);
      return response.json();
    };
    try {
      expect(await check()).toMatchObject({ job: null, wakeProtocol: 2, queueIdle: true, idlePollMs: 3_600_000 });
      const run = await createAgentRun(user.id, { requestId: randomUUID() });
      expect((await check()).job.id).toBe(run.id);
      expect(await check()).toMatchObject({ job: null, wakeProtocol: 2, queueIdle: false, idlePollMs: 30_000 });
      await cancelAgentRun(user.id, run.id);
      expect(await check()).toMatchObject({ job: null, wakeProtocol: 2, queueIdle: true, idlePollMs: 3_600_000 });
    } finally { vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", ""); }
  });
  it("claims a run, serves its fixed snapshot through both tools, completes once and deduplicates transport retries", async () => {
    const { user, task } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() });
    const job = await claim();
    expect(job.id).toBe(run.id);
    await getDb().update(tasks).set({ title: "이후 수정된 작업" }).where(eq(tasks.id, task.id));
    const client = await clientFor(job);
    try {
      expect((await client.listTools()).tools.map(({ name }) => name).sort()).toEqual(["get_today_context", "propose_plan"]);
      const context = await client.callTool({ name: "get_today_context", arguments: {} });
      expect(context.isError).not.toBe(true);
      expect(context.structuredContent).toEqual(job.context);
      const proposed = await client.callTool({ name: "propose_plan", arguments: { recommendations: output(task.id).recommendations } });
      expect(proposed.isError).not.toBe(true);
      expect(proposed.structuredContent).toEqual({ recommendations: output(task.id).recommendations, fingerprint: job.context.fingerprint });
    } finally { await client.close(); }
    const completion = { action: "complete", workerId, id: job.id, generation: job.generation, result: output(task.id) };
    const request = signed(completion);
    const first = await workerPost(request());
    expect(first.status).toBe(200);
    expect((await first.json()).run.status).toBe("succeeded");
    expect((await workerPost(request())).status).toBe(409);
    expect((await send(completion)).status).toBe(200);
    const [stored] = await getDb().select().from(agentRuns).where(eq(agentRuns.id, job.id));
    expect(stored.status).toBe("succeeded");
    expect(stored.result).toEqual(output(task.id));
    expect(stored.toolCalls).toBe(2);
    expect((await getAgentEvents(user.id, job.id)).map(({ code }) => code)).toEqual(["queued", "claimed", "succeeded"]);
  });

  it("rejects foreign workers, owner escapes and foreign evidence without publishing a result", async () => {
    const owner = await fixture();
    const other = await fixture(true);
    const foreignRun = await createAgentRun(other.user.id, { requestId: randomUUID() });
    vi.stubEnv("LIFE_OS_AGENT_OWNER_ID", owner.user.id);
    const run = await createAgentRun(owner.user.id, { requestId: randomUUID() });
    expect((await send({ action: "claim", workerId: "foreign-worker" })).status).toBe(403);
    const job = await claim();
    expect(job.id).toBe(run.id);
    expect((await getAgentRun(other.user.id, foreignRun.id)).status).toBe("queued");
    expect((await send({ action: "heartbeat", workerId, id: foreignRun.id, generation: 1 })).status).toBe(404);
    const client = await clientFor(job);
    try {
      expect((await client.callTool({ name: "get_today_context", arguments: { userId: other.user.id } })).isError).toBe(true);
      expect((await client.callTool({ name: "propose_plan", arguments: { recommendations: output(other.task.id).recommendations } })).isError).toBe(true);
      expect((await client.callTool({ name: "list_tasks", arguments: {} })).isError).toBe(true);
    } finally { await client.close(); }
    expect((await send({ action: "complete", workerId, id: job.id, generation: job.generation, result: output(other.task.id) })).status).toBe(400);
    expect((await getAgentRun(owner.user.id, run.id)).result).toBeNull();
  });

  it("retries through the API, fences the old generation and rejects late completion after cancellation", async () => {
    const { user, task } = await fixture();
    const run = await createAgentRun(user.id, { requestId: randomUUID() });
    const first = await claim();
    expect((await send({ action: "heartbeat", workerId, id: run.id, generation: first.generation })).status).toBe(200);
    const failed = await send({ action: "fail", workerId, id: run.id, generation: first.generation, errorCode: "runtime_failed" });
    expect(failed.status).toBe(200);
    expect((await failed.json()).run.status).toBe("queued");
    const second = await claim();
    expect(second.generation).toBe(first.generation + 1);
    expect((await send({ action: "complete", workerId, id: run.id, generation: first.generation, result: output(task.id) })).status).toBe(409);
    const stale = await send({ action: "heartbeat", workerId, id: run.id, generation: first.generation });
    expect(await stale.json()).toEqual({ continue: false });
    await cancelAgentRun(user.id, run.id);
    const heartbeat = await send({ action: "heartbeat", workerId, id: run.id, generation: second.generation });
    expect(heartbeat.status).toBe(200);
    expect(await heartbeat.json()).toEqual({ continue: false });
    expect((await send({ action: "complete", workerId, id: run.id, generation: second.generation, result: output(task.id) })).status).toBe(409);
    expect((await mcpPost(new Request(second.mcpUrl, { method: "POST", headers: { authorization: `Bearer ${second.toolToken}` }, body: "{}" }))).status).toBe(409);
    expect((await getAgentRun(user.id, run.id)).status).toBe("cancelled");
    expect((await getAgentEvents(user.id, run.id)).map(({ code }) => code)).toEqual(["queued", "claimed", "retrying", "claimed", "cancelled"]);
  });

  it("does not queue incomplete context or expose it as a worker job", async () => {
    const { user } = await fixture();
    await getDb().update(externalCalendars).set({ lastSyncedAt: null }).where(eq(externalCalendars.userId, user.id));
    await expect(createAgentRun(user.id, { requestId: randomUUID() })).rejects.toMatchObject({ code: "AGENT_CONTEXT_INCOMPLETE" });
    expect(await getDb().select().from(agentRuns).where(eq(agentRuns.userId, user.id))).toHaveLength(0);
    const response = await send({ action: "claim", workerId });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ job: null, wakeProtocol: 2, queueIdle: true, idlePollMs: 3_600_000 });
  });

  it("maps the real control client's failure codes to retryable and terminal server states", async () => {
    const { user } = await fixture();
    const control = createControlClient({ baseUrl: "https://life-os.test", secret, workerId, authMode: "chatgpt", codexHome: "/tmp/life-os-control-test-home", port: 3003 }, async (url, init) => {
      const request = new Request(String(url), init);
      nonces.push(request.headers.get("x-agent-request-id")!);
      return workerPost(request);
    });
    const run = await createAgentRun(user.id, { requestId: randomUUID() });
    const first = await control.claim();
    expect(first?.id).toBe(run.id);
    await control.fail(first!, "RUNTIME_FAILED");
    expect(await getAgentRun(user.id, run.id)).toMatchObject({ status: "queued", errorCode: "runtime_failed", attempts: 1 });
    const second = await control.claim();
    expect(second?.generation).toBe(first!.generation + 1);
    await control.fail(second!, "RUNTIME_FAILED");
    expect(await getAgentRun(user.id, run.id)).toMatchObject({ status: "failed", errorCode: "runtime_failed", attempts: 2 });
    const invalidRun = await createAgentRun(user.id, { requestId: randomUUID() });
    const invalid = await control.claim();
    expect(invalid?.id).toBe(invalidRun.id);
    await control.fail(invalid!, "INVALID_RESULT");
    expect(await getAgentRun(user.id, invalidRun.id)).toMatchObject({ status: "failed", errorCode: "invalid_result", attempts: 1 });
    expect(await control.heartbeat(invalid!)).toBe(false);
    expect(await control.claim()).toBeNull();
  });
});
