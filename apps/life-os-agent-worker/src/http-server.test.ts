import { randomUUID } from "node:crypto";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signedHeaders } from "./control-client.js";
import { createWorkerRequestHandler } from "./http-server.js";
import type { SupervisorState } from "./supervisor.js";

const config = { secret: "wake-secret-".repeat(4), workerId: "worker-a" };
const body = JSON.stringify({ action: "wake", workerId: config.workerId });
const cleanup: (() => Promise<void>)[] = [];

async function fixture() {
  const wake = { wake: vi.fn(), persist: vi.fn(async () => {}) };
  const state: SupervisorState = { stopping: false, controlHealthy: false, active: false };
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
    expect((await fetch(`${url}/healthz`)).status).toBe(200);
    expect((await fetch(`${url}/readyz`)).status).toBe(503);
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
