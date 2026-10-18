import { createHmac } from "node:crypto";
import { existsSync, mkdtempSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, describe, expect, it, vi } from "vitest";
import { readConfig, type WorkerConfig } from "./config.js";
import { boundedJson, createControlClient, signedHeaders, type ControlClient } from "./control-client.js";
import { parseJob, parseResult, WorkerError, type AgentJob, type ErrorCode } from "./contracts.js";
import { childEnvironment, runIsolatedProcess } from "./process-runner.js";
import { executeJob } from "./supervisor.js";

const config = { authMode: "api-key", codexHome: mkdtempSync(join(tmpdir(), "agent-worker-auth-")), baseUrl: "https://base.example", secret: "worker-secret-".repeat(3), workerId: "test-worker", apiKey: "model-secret-value", port: 3003 } satisfies WorkerConfig;
afterAll(async () => { await rm(config.codexHome, { recursive: true, force: true }); });
const result = { summary: "오늘 정리", recommendations: [{ taskId: "task-1", reason: "중요한 일" }], safetyWarnings: [] };
const job = (): AgentJob => ({ id: "run-1", userId: "user-1", generation: 1, deadlineAt: new Date(Date.now() + 180_000).toISOString(), context: { tasks: [] }, toolToken: "short-lived-token", mcpUrl: "https://base.example/api/agent/mcp" });
const fakeClient = (): ControlClient => ({ claim: vi.fn(async () => null), heartbeat: vi.fn(async () => true), complete: vi.fn(async () => {}), fail: vi.fn(async () => {}) });
const fixture = (script: string) => ({ command: process.execPath, args: ["-e", script], terminationGraceMs: 30 });

async function waitForFile(path: string) {
  for (let i = 0; i < 100; i++) { if (existsSync(path)) return; await sleep(10); }
  throw new Error("fixture did not start");
}

function alive(pid: number) { try { process.kill(pid, 0); return true; } catch { return false; } }

describe("worker contract and credentials", () => {
  it.each<[ErrorCode, string]>([
    ["RUNTIME_FAILED", "runtime_failed"],
    ["INVALID_RESULT", "invalid_result"],
    ["DEADLINE_EXCEEDED", "runtime_timeout"],
    ["WORKER_SHUTDOWN", "worker_shutdown"],
    ["LEASE_LOST", "runtime_failed"],
  ])("submits %s using the server failure code %s in the signed body", async (internalCode, serverCode) => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ run: { status: "failed" } }));
    const client = createControlClient(config, fetcher as typeof fetch);
    const currentJob = job();

    await client.fail(currentJob, internalCode);

    const request = fetcher.mock.calls[0]![1]!;
    const rawBody = String(request.body);
    expect(JSON.parse(rawBody)).toEqual({
      action: "fail", id: currentJob.id, generation: currentJob.generation,
      errorCode: serverCode, workerId: config.workerId,
    });
    const headers = request.headers as Record<string, string>;
    expect(headers["x-agent-signature"]).toBe(createHmac("sha256", config.secret)
      .update(`${headers["x-agent-timestamp"]}\n${headers["x-agent-request-id"]}\n${rawBody}`).digest("hex"));
  });

  it("signs the exact raw body, timestamp and UUID and generates a new nonce each request", async () => {
    const headers = signedHeaders('{"action":"claim"}', config.secret, "1720000000000", "5fda3a67-75fb-41c6-9462-c2964e8abcbc");
    expect(headers["x-agent-signature"]).toBe(createHmac("sha256", config.secret).update('1720000000000\n5fda3a67-75fb-41c6-9462-c2964e8abcbc\n{"action":"claim"}').digest("hex"));
    const fetcher = vi.fn(async () => Response.json({ job: null }));
    const client = createControlClient(config, fetcher as typeof fetch);
    await client.claim(); await client.claim();
    const requests = fetcher.mock.calls as unknown as [string, RequestInit][];
    expect(JSON.parse(String(requests[0]![1].body))).toEqual({ action: "claim", workerId: config.workerId });
    expect(requests[0]![0]).toBe("https://base.example/api/internal/agent-worker");
    expect(requests[0]![1].redirect).toBe("error");
    expect((requests[0]![1].headers as Record<string, string>)["x-agent-request-id"]).not.toBe((requests[1]![1].headers as Record<string, string>)["x-agent-request-id"]);
  });
  it("sends native chat IDs only in the server-only completion binding", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ run: { status: "succeeded" } }));
    const runtimeBinding = { threadId: "native-thread", turnId: "native-turn" };
    await createControlClient(config, fetcher).complete(job(), result, runtimeBinding);
    const body = JSON.parse(String(fetcher.mock.calls[0]![1]!.body));
    expect(body).toMatchObject({ action: "complete", result, runtimeBinding });
    expect(body).not.toHaveProperty("hostId");
    expect(body.runtimeBinding).not.toHaveProperty("hostId");
  });
  it("fails closed on authentication errors, invalid response, oversize data and foreign MCP", async () => {
    for (const response of [new Response("secret", { status: 401 }), Response.json({}), Response.json({ job: { ...job(), mcpUrl: "https://evil.example/api/agent/mcp" } })]) {
      const client = createControlClient(config, vi.fn(async () => response));
      await expect(client.claim()).rejects.toThrow("RUNTIME_FAILED");
    }
    await expect(boundedJson(new Response("x".repeat(100)), 10)).rejects.toThrow("RUNTIME_FAILED");
    expect(() => parseJob({ ...job(), mcpUrl: "https://base.example/api/agent/mcp?token=x" }, config.baseUrl)).toThrow();
  });
  it("validates URL, credential presence and configuration without leaking values", () => {
    const env = { LIFE_OS_AGENT_AUTH_MODE: "api-key", LIFE_OS_AGENT_BASE_URL: config.baseUrl, LIFE_OS_AGENT_WORKER_SECRET: config.secret, OPENAI_API_KEY: config.apiKey };
    expect(readConfig(env).workerId).toBe("base-agent-1");
    expect(readConfig({ ...env, LIFE_OS_AGENT_BASE_URL: "http://localhost:3000" }).baseUrl).toBe("http://localhost:3000");
    for (const url of ["http://remote.example", "https://u:p@base.example", "https://base.example/path", "ftp://localhost"]) expect(() => readConfig({ ...env, LIFE_OS_AGENT_BASE_URL: url })).toThrow();
    expect(() => readConfig({ ...env, OPENAI_API_KEY: "" })).toThrow("MODEL_AUTH_REQUIRED");
    const child = childEnvironment(config, job(), "/isolated");
    expect(Object.keys(child).sort()).toEqual(["BASE_AGENT_TOOL_TOKEN", "CODEX_API_KEY", "CODEX_HOME", "HOME", "LANG", "NODE_ENV", "PATH", "TMPDIR"].sort());
    expect(JSON.stringify(child)).not.toContain(config.secret);
  });
  it("rejects invalid structured results and duplicate or excessive selections", () => {
    expect(parseResult(result)).toEqual(result);
    for (const value of [{ ...result, rawLogs: "secret" }, { ...result, recommendations: Array(4).fill(result.recommendations[0]) }, { ...result, recommendations: Array(2).fill(result.recommendations[0]) }]) expect(() => parseResult(value)).toThrow("INVALID_RESULT");
  });
});

describe("isolated child lifecycle", () => {
  it("preserves the dedicated login home while deleting each job home and withholding API keys in ChatGPT mode", async () => {
    const authConfig = { ...config, authMode: "chatgpt" as const };
    const output = await runIsolatedProcess(authConfig, job(), new AbortController().signal, fixture(`process.stdin.resume();process.stdin.on("end",()=>process.stdout.write(JSON.stringify({summary:JSON.stringify({home:process.env.HOME,codexHome:process.env.CODEX_HOME,hasKey:Boolean(process.env.CODEX_API_KEY||process.env.OPENAI_API_KEY)}),recommendations:[],safetyWarnings:[]})))`));
    const details = JSON.parse("result" in output ? output.result.summary : output.summary);
    expect(details.codexHome).toBe(config.codexHome);
    expect(details.hasKey).toBe(false);
    expect(existsSync(details.home)).toBe(false);
    expect(existsSync(config.codexHome)).toBe(true);
  });
  it("runs with an allowlist and removes its app-owned home, discarding stderr", async () => {
    const output = await runIsolatedProcess(config, job(), new AbortController().signal, fixture(`let s=''; process.stdin.on('data', c=>s+=c); process.stdin.on('end',()=>{ process.stderr.write('raw reasoning '+process.env.CODEX_API_KEY); process.stdout.write(JSON.stringify({ summary: JSON.stringify({names:Object.keys(process.env), home:process.env.HOME}), recommendations:[], safetyWarnings:[] })); });`));
    const details = JSON.parse(output.summary) as { names: string[]; home: string };
    expect(details.names).not.toContain("DATABASE_URL");
    expect(details.names).not.toContain("LIFE_OS_AGENT_WORKER_SECRET");
    expect(existsSync(details.home)).toBe(false);
    expect(JSON.stringify(output)).not.toContain(config.apiKey);
  });
  it("rejects nonzero exit, invalid JSON and excessive output without returning logs", async () => {
    for (const script of ["process.stderr.write('secret');process.exit(2)", "process.stdout.write('raw secret')", "process.stdout.write('x'.repeat(70000))"]) {
      await expect(runIsolatedProcess(config, job(), new AbortController().signal, fixture(script))).rejects.toBeInstanceOf(WorkerError);
    }
  });
  it("kills the actual process group after heartbeat cancellation, including a SIGTERM-resistant grandchild", async () => {
    const dir = await mkdtemp(join(tmpdir(), "agent-test-"));
    const pidfile = join(dir, "pids");
    let parent = 0;
    try {
      const client = fakeClient();
      client.heartbeat = vi.fn(async () => { await waitForFile(pidfile); return false; });
      const childScript = "process.on('SIGTERM',()=>{});setInterval(()=>{},1000)";
      const script = `const {spawn}=require('node:child_process');const fs=require('node:fs'); process.on('SIGTERM',()=>{});const c=spawn(process.execPath,['-e',${JSON.stringify(childScript)}],{stdio:'ignore'}); fs.writeFileSync(${JSON.stringify(pidfile)},String(c.pid));setInterval(()=>{},1000);`;
      await executeJob(config, client, job(), new AbortController().signal, (c, j, signal) => runIsolatedProcess(c, j, signal, { ...fixture(script), onSpawn: (pid) => { parent = pid; } }), 20);
      const grandchild = Number(await readFile(pidfile, "utf8"));
      for (let i = 0; i < 100 && alive(grandchild); i++) await sleep(10);
      expect(alive(parent)).toBe(false);
      expect(alive(grandchild)).toBe(false);
      expect(client.complete).not.toHaveBeenCalled();
      expect(client.fail).toHaveBeenCalledWith(expect.anything(), "LEASE_LOST");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it("enforces the deadline and shutdown on an actual long-running child", async () => {
    for (const mode of ["deadline", "shutdown"] as const) {
      const client = fakeClient();
      const stop = new AbortController();
      const currentJob = { ...job(), deadlineAt: new Date(Date.now() + (mode === "deadline" ? 100 : 180_000)).toISOString() };
      let pid = 0;
      await executeJob(config, client, currentJob, stop.signal, (c, j, signal) => runIsolatedProcess(c, j, signal, { ...fixture("process.on('SIGTERM',()=>{});setInterval(()=>{},1000)"), onSpawn: (value) => { pid = value; if (mode === "shutdown") setTimeout(() => stop.abort(), 50); } }));
      expect(alive(pid)).toBe(false);
      expect(client.fail).toHaveBeenCalledWith(currentJob, mode === "deadline" ? "DEADLINE_EXCEEDED" : "WORKER_SHUTDOWN");
    }
  });
});

describe("lease authority and result submission", () => {
  it("submits a chat binding separately from the result and rejects a binding for today jobs", async () => {
    const client = fakeClient();
    const runtimeBinding = { threadId: "new-thread", turnId: "new-turn" };
    const currentJob = { ...job(), kind: "chat_turn" as const };
    await executeJob(config, client, currentJob, new AbortController().signal, async () => ({ result, runtimeBinding }));
    expect(client.complete).toHaveBeenCalledWith(currentJob, result, runtimeBinding);
    await executeJob(config, client, job(), new AbortController().signal, async () => ({ result, runtimeBinding }));
    expect(client.complete).toHaveBeenCalledTimes(1);
    expect(client.fail).toHaveBeenLastCalledWith(expect.anything(), "INVALID_RESULT");
  });
  it("does not complete when a pending heartbeat fails after runtime completion", async () => {
    const client = fakeClient();
    client.heartbeat = vi.fn(async () => { await sleep(50); throw new Error("raw error"); });
    await executeJob(config, client, job(), new AbortController().signal, async () => { await sleep(30); return result; }, 10);
    expect(client.complete).not.toHaveBeenCalled();
    expect(client.fail).toHaveBeenCalledWith(expect.anything(), "LEASE_LOST");
  });
  it("checks ownership before a fast completion and rejects leaked credential strings", async () => {
    const client = fakeClient();
    await executeJob(config, client, job(), new AbortController().signal, async () => result);
    expect(client.heartbeat).toHaveBeenCalledOnce();
    expect(client.complete).toHaveBeenCalledWith(expect.anything(), result);
    await executeJob(config, client, job(), new AbortController().signal, async () => ({ ...result, summary: config.apiKey }));
    expect(client.complete).toHaveBeenCalledTimes(1);
    expect(client.fail).toHaveBeenLastCalledWith(expect.anything(), "INVALID_RESULT");
  });
});
