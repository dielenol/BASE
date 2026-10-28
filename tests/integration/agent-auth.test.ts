import { createHmac, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, getPool } from "@/db/client";
import { agentIntegrations, agentWorkerNonces, externalCalendars, googleConnections, tasks, users } from "@/db/schema";
import { POST as mcpPost } from "@/app/api/agent/mcp/route";
import { readAgentBody, requireAgentBrowser } from "@/modules/agent-auth/http";
import { authenticateAgentIntegration, createAgentIntegration, listAgentIntegrations, revokeAgentIntegration } from "@/modules/agent-auth/integrations";
import { authenticateAgentRunToken, consumeAgentToolCall, signAgentRunToken } from "@/modules/agent-auth/run-token";
import { authenticateAgentWorker, verifyAgentWorkerCredentials } from "@/modules/agent-auth/worker";
import { cancelAgentRun, claimAgentRun, completeAgentRun, createAgentRun } from "@/modules/agent-runs/repository";

// Auth.js requires a Next request runtime. These cases verify rejection before
// session resolution; the browser suite covers a real signed-in request.
vi.mock("@/modules/auth/session", () => ({
  AuthenticationError: class extends Error {},
  requireUser: vi.fn(() => { throw new Error("Browser session must not be resolved by these rejection tests."); }),
}));

const secret = "integration-agent-worker-secret-32-characters";
let owner: string;
let stranger: string;
let taskId: string;
const nonceIds: string[] = [];
beforeAll(async () => {
  const rows = await getDb().insert(users).values([{ email: `agent-auth-${randomUUID()}@life-os.local` }, { email: `agent-auth-other-${randomUUID()}@life-os.local` }]).returning();
  owner = rows[0].id; stranger = rows[1].id;
  process.env.LIFE_OS_AGENT_OWNER_ID = owner;
  process.env.LIFE_OS_AGENT_WORKER_SECRET = secret;
  process.env.LIFE_OS_AGENT_WORKER_ID = "base-agent-1";
  await getDb().insert(googleConnections).values({ userId: owner, accessTokenEncrypted: "invalid-test-token-no-http", expiresAt: new Date("2099-01-01"), scope: "calendar" });
  await getDb().insert(externalCalendars).values({ userId: owner, googleCalendarId: randomUUID(), name: "Agent auth fixture", kind: "life_os", accessRole: "owner", isSelected: true, syncState: "synced", lastSyncedAt: new Date() });
  const [task] = await getDb().insert(tasks).values({ userId: owner, title: "인증 검증용 작업", status: "active", durationMinutes: 30 }).returning();
  taskId = task.id;
});
afterAll(async () => {
  if (nonceIds.length) await getDb().delete(agentWorkerNonces).where(inArray(agentWorkerNonces.requestId, nonceIds));
  await getDb().delete(users).where(inArray(users.id, [owner, stranger]));
  delete process.env.LIFE_OS_AGENT_OWNER_ID;
  delete process.env.LIFE_OS_AGENT_WORKER_SECRET;
  delete process.env.LIFE_OS_AGENT_WORKER_ID;
  await getPool().end();
});
async function mcpClient(token: string) {
  const client = new Client({ name: "base-integration-test", version: "1" });
  const transport = new StreamableHTTPClientTransport(new URL("https://life-os.test/api/agent/mcp"), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: async (url, init) => mcpPost(new Request(String(url), init)),
  });
  await client.connect(transport);
  return client;
}
describe("agent authorization across the actual MCP protocol and database", () => {
  it("stores only a hash, scopes ownership, and revokes/expirs tokens", async () => {
    const { token, integration } = await createAgentIntegration(owner, { name: "개인 Codex" });
    expect(await authenticateAgentIntegration(token)).toMatchObject({ userId: owner, scopes: ["read", "propose"] });
    const [stored] = await getDb().select().from(agentIntegrations).where(eq(agentIntegrations.id, integration.id));
    expect(stored.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.tokenHash).not.toBe(token);
    expect(await listAgentIntegrations(stranger)).toEqual([]);
    expect(JSON.stringify(await listAgentIntegrations(owner))).not.toContain("tokenHash");
    await expect(revokeAgentIntegration(stranger, integration.id)).rejects.toMatchObject({ status: 404 });
    await revokeAgentIntegration(owner, integration.id);
    await expect(authenticateAgentIntegration(token)).rejects.toMatchObject({ status: 401 });
    const expired = await createAgentIntegration(owner, { name: "만료 연결" }, new Date(Date.now() - 31 * 86_400_000));
    await expect(authenticateAgentIntegration(expired.token)).rejects.toMatchObject({ status: 401 });
  });
  it("initializes and calls all read tools through the official Streamable HTTP client", async () => {
    const { token } = await createAgentIntegration(owner, { name: "MCP protocol" });
    const client = await mcpClient(token);
    try {
      expect((await client.listTools()).tools).toHaveLength(5);
      const result = await client.callTool({ name: "get_today_context", arguments: {} });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({ freshness: { complete: true }, tasks: [expect.objectContaining({ id: taskId })] });
      expect((await client.callTool({ name: "list_tasks", arguments: { userId: stranger } })).isError).toBe(true);
    } finally { await client.close(); }
    const wrongOrigin = await mcpPost(new Request("https://life-os.test/api/agent/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, origin: "https://attacker.test" }, body: "{}" }));
    expect(wrongOrigin.status).toBe(403);
    await revokeAgentIntegration(owner, (await getDb().select({ id: agentIntegrations.id }).from(agentIntegrations).where(and(eq(agentIntegrations.userId, owner), eq(agentIntegrations.name, "MCP protocol"))))[0].id);
    expect((await mcpPost(new Request("https://life-os.test/api/agent/mcp", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: "{}" }))).status).toBe(401);
  });
  it("binds runner tokens to the lease and fixed snapshot, limits tools, and fences cancellation", async () => {
    const run = await createAgentRun(owner, { requestId: randomUUID() });
    const claimed = await claimAgentRun("base-agent-1", owner);
    expect(claimed?.id).toBe(run.id);
    const token = signAgentRunToken(claimed!, "base-agent-1");
    const auth = await authenticateAgentRunToken(token);
    const client = await mcpClient(token);
    try {
      expect((await client.listTools()).tools.map(({ name }) => name).sort()).toEqual(["get_today_context", "propose_plan"]);
      const response = await client.callTool({ name: "get_today_context", arguments: {} });
      expect(response.structuredContent).toEqual(claimed!.context);
      for (let i = 1; i < 20; i++) await consumeAgentToolCall(auth.claims);
      await expect(consumeAgentToolCall(auth.claims)).rejects.toMatchObject({ status: 403 });
      expect((await client.callTool({ name: "get_today_context", arguments: {} })).isError).toBe(true);
      await cancelAgentRun(owner, run.id);
      await expect(authenticateAgentRunToken(token)).rejects.toMatchObject({ code: "AGENT_LEASE_LOST" });
    } finally { await client.close(); }
    // Mutate significant signature bits, not the base64url padding bits.
    const index = token.lastIndexOf(".") + 1;
    const forged = token.slice(0, index) + (token[index] === "A" ? "B" : "A") + token.slice(index + 1);
    await expect(authenticateAgentRunToken(forged)).rejects.toMatchObject({ status: 401 });
  });
  it("rejects HMAC replays, wrong body signatures, old clocks, and missing credentials", async () => {
    const raw = JSON.stringify({ action: "claim", workerId: "base-agent-1" });
    const timestamp = String(Date.now());
    const requestId = randomUUID(); nonceIds.push(requestId);
    const signature = createHmac("sha256", secret).update(`${timestamp}\n${requestId}\n${raw}`).digest("hex");
    const request = () => new Request("https://life-os.test/api/internal/agent-worker", { method: "POST", headers: { "x-agent-timestamp": timestamp, "x-agent-request-id": requestId, "x-agent-signature": signature }, body: raw });
    expect(verifyAgentWorkerCredentials(request(), raw)).toMatchObject({ userId: owner, workerId: "base-agent-1" });
    expect(await getDb().select().from(agentWorkerNonces).where(eq(agentWorkerNonces.requestId, requestId))).toHaveLength(0);
    expect(await authenticateAgentWorker(request(), raw)).toMatchObject({ userId: owner, workerId: "base-agent-1" });
    await expect(authenticateAgentWorker(request(), raw)).rejects.toMatchObject({ code: "AGENT_WORKER_REPLAY" });
    await expect(authenticateAgentWorker(request(), raw + " ")).rejects.toMatchObject({ status: 401 });
    await expect(authenticateAgentWorker(request(), raw, new Date(Date.now() + 120_000))).rejects.toMatchObject({ status: 401 });
    await expect(authenticateAgentWorker(new Request("https://life-os.test"), raw)).rejects.toMatchObject({ status: 401 });
  });
  it("does not let bearer tools invoke browser mutations and bounds streamed body size", async () => {
    await expect(requireAgentBrowser(new Request("https://life-os.test", { method: "POST", headers: { authorization: "Bearer test", origin: "https://life-os.test" } }), true)).rejects.toMatchObject({ code: "AGENT_BROWSER_REQUIRED" });
    await expect(requireAgentBrowser(new Request("https://life-os.test", { method: "POST" }), true)).rejects.toMatchObject({ code: "AGENT_ORIGIN_REQUIRED" });
    await expect(requireAgentBrowser(new Request("https://life-os.test", { method: "POST", headers: { origin: "https://attacker.test" } }), true)).rejects.toThrow();
    await expect(readAgentBody(new Request("https://life-os.test", { method: "POST", body: "x".repeat(20) }), 10)).rejects.toMatchObject({ status: 413 });
  });
  it("successfully validates an empty recommendation when there are no saved tasks", async () => {
    await getDb().delete(tasks).where(eq(tasks.userId, owner));
    const run = await createAgentRun(owner, { requestId: randomUUID() });
    const claimed = (await claimAgentRun("base-agent-1", owner))!;
    const client = await mcpClient(signAgentRunToken(claimed, "base-agent-1"));
    try {
      expect((await client.callTool({ name: "get_today_context", arguments: {} })).structuredContent).toMatchObject({ tasks: [] });
      expect((await client.callTool({ name: "propose_plan", arguments: { recommendations: [] } })).isError).not.toBe(true);
      expect(await completeAgentRun("base-agent-1", run.id, claimed.generation, { summary: "오늘 추천할 저장된 작업이 없습니다.", recommendations: [], safetyWarnings: [] })).toMatchObject({ status: "succeeded", result: { recommendations: [] } });
    } finally { await client.close(); }
  });
});
