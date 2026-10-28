import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { createWorkerRequestHandler } from "../../../apps/life-os-agent-worker/src/http-server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAgentWorkerWakeConfig, scheduleAgentWorkerWake } from "./wake";

beforeEach(() => {
  vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", "https://agent.example.test");
  vi.stubEnv("LIFE_OS_AGENT_WORKER_SECRET", "test-agent-worker-secret-32-characters");
  vi.stubEnv("LIFE_OS_AGENT_WORKER_ID", "base-agent-1");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("agent worker wake", () => {
  it("keeps the app environment usable when the optional wake URL is malformed", async () => {
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/life_os_test");
    vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", "agent.example.test");
    vi.resetModules();
    const { getServerEnv } = await import("@/lib/env");
    expect(getServerEnv().LIFE_OS_AGENT_WORKER_URL).toBe("agent.example.test");
    expect(getAgentWorkerWakeConfig()).toBeNull();
  });
  it("delivers the web signature to the actual worker HTTP handler without a DB request", async () => {
    const wake = { wake: vi.fn(), persist: vi.fn(async () => {}) };
    const handler = createWorkerRequestHandler({ secret: process.env.LIFE_OS_AGENT_WORKER_SECRET!, workerId: "base-agent-1" },
      { active: false, controlHealthy: true, stopping: false }, wake);
    const server = createServer(handler.handle);
    try {
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Expected local test port");
      vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", `http://127.0.0.1:${address.port}`);
      await scheduleAgentWorkerWake();
      expect(wake.wake).toHaveBeenCalledTimes(1);
    } finally {
      handler.close(); server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
  it.each(["", "http://agent.example.test", "https://user:secret@agent.example.test", "https://agent.example.test/path", "https://agent.example.test/?token=secret"])("does not send secrets to an invalid origin %s", async (url) => {
    vi.stubEnv("LIFE_OS_AGENT_WORKER_URL", url);
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect(getAgentWorkerWakeConfig()).toBeNull();
    await expect(scheduleAgentWorkerWake()).rejects.toMatchObject({ code: "AGENT_WAKE_NOT_CONFIGURED" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses a purpose-bound signed request and bounded retries with fresh nonces", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ wakeProtocol: 2, durable: true }, { status: 202 }));
    vi.stubGlobal("fetch", fetcher);
    await scheduleAgentWorkerWake();
    expect(fetcher).toHaveBeenCalledTimes(2);
    const ids: string[] = [];
    for (const [url, init] of fetcher.mock.calls) {
      expect(String(url)).toBe("https://agent.example.test/internal/wake");
      expect(init).toMatchObject({ method: "POST", redirect: "error", cache: "no-store", body: JSON.stringify({ action: "wake", workerId: "base-agent-1" }) });
      const headers = new Headers(init?.headers);
      const id = headers.get("x-agent-request-id")!; ids.push(id);
      expect(headers.get("x-agent-signature")).toBe(createHmac("sha256", process.env.LIFE_OS_AGENT_WORKER_SECRET!)
        .update(`${headers.get("x-agent-timestamp")}\n${id}\n${init?.body}`).digest("hex"));
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
    expect(new Set(ids).size).toBe(2);
  });

  it("reports ambiguous delivery after three attempts without claiming enqueue success", async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error("offline")); vi.stubGlobal("fetch", fetcher);
    await expect(scheduleAgentWorkerWake()).rejects.toMatchObject({ status: 503, code: "AGENT_WAKE_DELIVERY_UNCONFIRMED" });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each([503, 429])("honors a %s retry deadline without repeated delivery attempts", async (status) => {
    const fetcher = vi.fn(async () => new Response(null, { status, headers: { "retry-after": "3600" } }));
    vi.stubGlobal("fetch", fetcher);
    await expect(scheduleAgentWorkerWake({ runId: "run-1", requestId: "request-1" })).rejects.toMatchObject({
      status: 503, code: "AGENT_WAKE_DEFERRED", retryAfterSeconds: 3600,
      details: { runId: "run-1", requestId: "request-1", delivery: "deferred" },
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("preserves HTTP-date retry deadlines", async () => {
    const now = new Date("2026-10-28T00:00:00Z").getTime();
    vi.spyOn(Date, "now").mockReturnValue(now);
    const fetcher = vi.fn(async () => new Response(null, { status: 503, headers: {
      "retry-after": new Date(now + 90_000).toUTCString(),
    } }));
    vi.stubGlobal("fetch", fetcher);
    await expect(scheduleAgentWorkerWake()).rejects.toMatchObject({ code: "AGENT_WAKE_DEFERRED", retryAfterSeconds: 90 });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it.each(["invalid", "0", "-1", "Infinity", "99999999999999999999"])("keeps bounded retries for an unusable deadline %s", async (value) => {
    const fetcher = vi.fn(async () => new Response(null, { status: 503, headers: { "retry-after": value } }));
    vi.stubGlobal("fetch", fetcher);
    await expect(scheduleAgentWorkerWake()).rejects.toMatchObject({ code: "AGENT_WAKE_DELIVERY_UNCONFIRMED" });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("rejects a legacy 202 without a durable protocol acknowledgement", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 202 })); vi.stubGlobal("fetch", fetcher);
    await expect(scheduleAgentWorkerWake({ runId: "run-1", requestId: "request-1" })).rejects.toMatchObject({
      status: 503, code: "AGENT_WAKE_DELIVERY_UNCONFIRMED", details: { runId: "run-1", requestId: "request-1", delivery: "unconfirmed" },
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("does not retry an authentication rejection", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 401 })); vi.stubGlobal("fetch", fetcher);
    await expect(scheduleAgentWorkerWake()).rejects.toMatchObject({ status: 503 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
