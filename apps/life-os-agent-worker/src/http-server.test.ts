import { randomUUID } from "node:crypto";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ControlRequestError, signedHeaders, type ControlClient } from "./control-client.js";
import { createWorkerRequestHandler } from "./http-server.js";
import { runSupervisor, type SupervisorState } from "./supervisor.js";

const config = { secret: "wake-secret-".repeat(4), workerId: "worker-a" };
const body = JSON.stringify({ action: "wake", workerId: config.workerId });
const cleanup: (() => Promise<void>)[] = [];

async function fixture() {
  const wake = { wake: vi.fn(), persist: vi.fn(async () => {}) };
  const state: SupervisorState = { stopping: false, controlHealthy: true, active: false };
  const handler = createWorkerRequestHandler(config, state, wake);
  const server: Server = createServer(handler.handle);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cleanup.push(async () => {
    handler.close(); server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const post = (raw = body, headers: Record<string, string> = signedHeaders(raw, config.secret)) =>
    fetch(`${url}/internal/wake`, { method: "POST", headers, body: raw });
  return { url, post, wake, state, handler };
}

afterEach(async () => {
  vi.restoreAllMocks();
  for (const close of cleanup.splice(0)) await close();
});

describe("signed worker wake receiver", () => {
  it("accepts authenticated wake requests and preserves health/readiness behavior", async () => {
    const { url, post, wake, state } = await fixture();
    state.controlHealthy = false;
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    expect((await fetch(`${url}/readyz`)).status).toBe(503);
    state.controlHealthy = true;
    expect((await post()).status).toBe(202);
    expect(wake.wake).toHaveBeenCalledOnce();
    state.controlHealthy = true;
    expect((await fetch(`${url}/readyz`)).status).toBe(200);
    state.stopping = true;
    expect((await fetch(`${url}/healthz`)).status).toBe(503);
    expect((await fetch(`${url}/readyz`)).status).toBe(503);
    expect((await fetch(`${url}/internal/wake`)).status).toBe(404);
    expect((await fetch(`${url}/internal/wake?extra=1`, { method: "POST" })).status).toBe(404);
  });
  it.each([900_000, 3_600_000])("defers signed wake admission during a %sms retry floor without replacing existing pending delivery", async (duration) => {
    const { post, wake, state } = await fixture();
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    expect((await post()).status).toBe(202);
    Object.assign(state, { controlHealthy: true, retryNotBefore: now + duration + 250 });
    const blocked = await post();
    expect(blocked.status).toBe(503); expect(blocked.headers.get("retry-after")).toBe(String(Math.ceil((duration + 250) / 1000)));
    expect(wake.persist).toHaveBeenCalledOnce(); expect(wake.wake).toHaveBeenCalledOnce();
    now += duration + 250;
    state.controlHealthy = false;
    // An expired floor is still closed while auth/claim revalidation is pending.
    const revalidating = await post();
    expect(revalidating.status).toBe(503); expect(revalidating.headers.get("retry-after")).toBe("1");
    expect(wake.persist).toHaveBeenCalledOnce();
    state.controlHealthy = true;
    expect((await post()).status).toBe(202); expect(wake.persist).toHaveBeenCalledTimes(2);
  });
  it("refuses an HTTP ACK while the expired supervisor floor is revalidating a deferred claim", async () => {
    const { post, wake, state } = await fixture();
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    const timers = vi.spyOn(globalThis, "setTimeout");
    const shutdown = new AbortController(); let finishClaim!: () => void;
    const control: ControlClient = {
      claim: vi.fn().mockRejectedValueOnce(new ControlRequestError(429))
        .mockImplementationOnce(() => new Promise<null>((resolve) => { finishClaim = () => resolve(null); })),
      heartbeat: vi.fn(async () => true), complete: vi.fn(async () => {}), fail: vi.fn(async () => {}),
    };
    const running = runSupervisor({ ...config, authMode: "api-key", apiKey: "synthetic-key", codexHome: "/tmp/unused-retry-test", baseUrl: "https://base.example", port: 3003 }, control, shutdown.signal, state, undefined, async () => true);
    try {
      await vi.waitFor(() => expect(state.retryNotBefore).toBe(now + 900_000));
      expect((await post()).status).toBe(503); expect(control.claim).toHaveBeenCalledOnce();
      now += 900_000;
      // Advance only the supervisor floor; keep native HTTP running on real I/O.
      const resume = timers.mock.calls.find(([, milliseconds]) => milliseconds === 900_000)![0] as () => void;
      resume(); await vi.waitFor(() => expect(control.claim).toHaveBeenCalledTimes(2));
      const blocked = await post(); expect(blocked.status).toBe(503); expect(blocked.headers.get("retry-after")).toBe("1");
      expect(wake.persist).not.toHaveBeenCalled(); expect(wake.wake).not.toHaveBeenCalled(); expect(control.claim).toHaveBeenCalledTimes(2);
      finishClaim(); await vi.waitFor(() => expect(state.controlHealthy).toBe(true));
      expect(state.retryNotBefore).toBeUndefined(); expect((await post()).status).toBe(202);
    } finally { finishClaim?.(); shutdown.abort(); await running; }
  });
  it("keeps startup unavailable until the first successful claim establishes control health", async () => {
    const { post, wake, state } = await fixture(); state.controlHealthy = false;
    const response = await post(); expect(response.status).toBe(503); expect(response.headers.get("retry-after")).toBe("1");
    expect(wake.persist).not.toHaveBeenCalled(); expect(wake.wake).not.toHaveBeenCalled();
    const invalid = await post(body, {}); expect(invalid.status).toBe(401); expect(invalid.headers.get("retry-after")).toBeNull();
  });
  it("rejects an admission whose control health fails while the durable write is in flight", async () => {
    const { post, wake, state } = await fixture();
    let finish!: () => void;
    wake.persist.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const pending = post(); await vi.waitFor(() => expect(wake.persist).toHaveBeenCalledOnce());
    state.controlHealthy = false; state.retryNotBefore = Date.now() + 900_000;
    finish(); const response = await pending;
    expect(response.status).toBe(503); expect(Number(response.headers.get("retry-after"))).toBeGreaterThanOrEqual(899);
    expect(wake.wake).not.toHaveBeenCalled();
  });
  it("acknowledges only after the durable write succeeds and refuses failed persistence", async () => {
    const { post, wake } = await fixture();
    let persist!: () => void;
    wake.persist.mockImplementationOnce(() => new Promise<void>((resolve) => { persist = resolve; }));
    let settled = false;
    const pending = post().then((response) => { settled = true; return response; });
    await vi.waitFor(() => expect(wake.persist).toHaveBeenCalledOnce());
    expect(settled).toBe(false); expect(wake.wake).not.toHaveBeenCalled();
    persist(); const response = await pending;
    expect(response.status).toBe(202); expect(await response.json()).toEqual({ wakeProtocol: 2, durable: true });
    wake.persist.mockRejectedValueOnce(new Error("disk unavailable"));
    expect((await post()).status).toBe(503);
  });
  it("rejects absent, malformed, tampered, stale and foreign-worker requests without waking", async () => {
    const { post, wake } = await fixture();
    // HTTP processing must not move the future timestamp inside the allowed window.
    vi.spyOn(Date, "now").mockReturnValue(Date.now());
    const valid = signedHeaders(body, config.secret);
    const badHeaders = [
      {},
      { ...valid, "x-agent-signature": "0".repeat(64) },
      { ...valid, "x-agent-signature": "f".repeat(63) },
      { ...valid, "x-agent-request-id": "not-a-uuid" },
      { ...valid, "x-agent-timestamp": "123" },
      signedHeaders(body, config.secret, String(Date.now() - 60_100)),
      signedHeaders(body, config.secret, String(Date.now() + 60_100)),
      signedHeaders(body, "other-secret"),
    ];
    for (const headers of badHeaders) expect((await post(body, headers)).status).toBe(401);
    expect((await post(`${body} `, valid)).status).toBe(401);
    for (const raw of ["invalid-json", "null", "[]", JSON.stringify({ action: "wake", workerId: "worker-b" }),
      JSON.stringify({ action: "claim", workerId: config.workerId }), JSON.stringify({ action: "wake", workerId: config.workerId, extra: true })]) {
      expect((await post(raw)).status).toBe(400);
    }
    expect(wake.wake).not.toHaveBeenCalled();
  });
  it("rejects replayed UUIDs, including case variants, without another wake", async () => {
    const { post, wake } = await fixture();
    const id = randomUUID();
    const timestamp = String(Date.now());
    const headers = signedHeaders(body, config.secret, timestamp, id);
    expect((await post(body, headers)).status).toBe(202);
    expect((await post(body, headers)).status).toBe(409);
    expect((await post(body, signedHeaders(body, config.secret, timestamp, id.toUpperCase()))).status).toBe(409);
    expect(wake.wake).toHaveBeenCalledOnce();
  });
  it("enforces the body bound for both declared-length and chunked requests", async () => {
    const { url, post, wake } = await fixture();
    const raw = "x".repeat(1025);
    expect((await post(raw)).status).toBe(413);
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(`${url}/internal/wake`, { method: "POST", headers: signedHeaders(raw, config.secret) }, (response) => {
        response.resume(); response.once("end", () => resolve(response.statusCode));
      });
      request.once("error", reject);
      request.write(raw.slice(0, 512)); request.end(raw.slice(512));
    });
    expect(status).toBe(413);
    expect(wake.wake).not.toHaveBeenCalled();
  });
  it("coalesces authenticated bursts with a trailing wake so later enqueues are not lost", async () => {
    const { post, wake } = await fixture();
    expect((await post()).status).toBe(202);
    expect(wake.wake).toHaveBeenCalledOnce();
    const responses = await Promise.all(Array.from({ length: 12 }, () => post()));
    expect(responses.every((response) => response.status === 202)).toBe(true);
    expect(wake.wake).toHaveBeenCalledOnce();
    await sleep(1050);
    expect(wake.wake).toHaveBeenCalledTimes(2);
  });
  it("bounds replay memory without evicting live UUIDs and frees expired entries", async () => {
    const { post } = await fixture();
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const first = signedHeaders(body, config.secret);
    expect((await post(body, first)).status).toBe(202);
    for (let offset = 1; offset < 1024; offset += 32) {
      const responses = await Promise.all(Array.from({ length: Math.min(32, 1024 - offset) }, () => post()));
      expect(responses.every((response) => response.status === 202)).toBe(true);
    }
    expect((await post()).status).toBe(429);
    expect((await post(body, first)).status).toBe(409);
    now += 60_001;
    expect((await post()).status).toBe(202);
  });
  it("cancels a queued trailing wake when the receiver closes", async () => {
    const { post, wake, handler } = await fixture();
    await post(); await post();
    handler.close();
    await sleep(1050);
    expect(wake.wake).toHaveBeenCalledOnce();
  });
});
