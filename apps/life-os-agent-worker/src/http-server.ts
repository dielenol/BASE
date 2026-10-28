import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, RequestListener } from "node:http";
import type { WorkerConfig } from "./config.js";
import type { SupervisorState } from "./supervisor.js";
import { IDLE_POLL_MS, WAKE_PROTOCOL, type WakeSignal } from "./wake-signal.js";

const MAX_BODY_BYTES = 1024;
const AUTH_WINDOW_MS = 60_000;
const MAX_REPLAY_ENTRIES = 1024;
const WAKE_INTERVAL_MS = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class RequestError extends Error {
  constructor(readonly status: number, readonly retryAfterSeconds?: number) { super("INVALID_WAKE_REQUEST"); }
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const cleanup = () => {
      clearTimeout(timeout);
      request.removeListener("data", onData);
      request.removeListener("end", onEnd);
      request.removeListener("error", onError);
      request.removeListener("aborted", onAbort);
    };
    const fail = (status: number) => { cleanup(); reject(new RequestError(status)); };
    const onData = (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) fail(413);
      else chunks.push(chunk);
    };
    const onEnd = () => { cleanup(); resolve(Buffer.concat(chunks).toString("utf8")); };
    const onError = () => fail(400);
    const onAbort = () => fail(400);
    const timeout = setTimeout(() => fail(408), 5000);
    request.on("data", onData);
    request.once("end", onEnd);
    request.once("error", onError);
    request.once("aborted", onAbort);
  });
}

export function createWorkerRequestHandler(config: Pick<WorkerConfig, "secret" | "workerId">,
  state: SupervisorState, wake: Pick<WakeSignal, "wake" | "persist">): { handle: RequestListener; close(): void } {
  const seen = new Map<string, number>();
  let wakeTimer: NodeJS.Timeout | undefined;
  let lastWakeAt = -Infinity;
  let closed = false;
  const triggerWake = () => {
    wakeTimer = undefined;
    if (closed) return;
    lastWakeAt = Date.now();
    wake.wake();
  };
  const scheduleWake = () => {
    if (closed || wakeTimer) return;
    const delay = lastWakeAt + WAKE_INTERVAL_MS - Date.now();
    if (delay <= 0) triggerWake();
    else wakeTimer = setTimeout(triggerWake, delay);
  };
  const requireAdmission = () => {
    if (state.stopping || closed) throw new RequestError(503);
    const remaining = (state.retryNotBefore ?? Date.now()) - Date.now();
    if (!state.controlHealthy || remaining > 0) throw new RequestError(503, Math.max(1, Math.ceil(remaining / 1_000)));
  };
  const handle: RequestListener = (request, response) => {
    if (request.method === "GET" && ["/healthz", "/readyz"].includes(request.url ?? "")) {
      const ready = !state.stopping && (request.url === "/healthz" || state.controlHealthy);
      response.writeHead(ready ? 200 : 503, { "content-type": "application/json", "cache-control": "no-store" });
      response.end(JSON.stringify({ status: ready ? "ok" : "unavailable", wakeProtocol: WAKE_PROTOCOL, idlePollMs: IDLE_POLL_MS, sourceRevision: process.env.LIFE_OS_AGENT_SOURCE_REVISION || "unknown" }));
      return;
    }
    if (request.method !== "POST" || request.url !== "/internal/wake") {
      request.resume();
      response.writeHead(404).end();
      return;
    }
    void (async () => {
      try {
        const timestamp = request.headers["x-agent-timestamp"];
        const requestId = request.headers["x-agent-request-id"];
        const signature = request.headers["x-agent-signature"];
        if (typeof timestamp !== "string" || !/^\d{13}$/.test(timestamp) ||
          Math.abs(Date.now() - Number(timestamp)) > AUTH_WINDOW_MS ||
          typeof requestId !== "string" || !UUID.test(requestId) ||
          typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) throw new RequestError(401);
        const length = request.headers["content-length"];
        if (length && (!/^\d+$/.test(length) || Number(length) > MAX_BODY_BYTES)) throw new RequestError(413);
        const raw = await readBody(request);
        const now = Date.now();
        // Recheck freshness after reading the body so a slow request cannot extend validity.
        if (Math.abs(now - Number(timestamp)) > AUTH_WINDOW_MS) throw new RequestError(401);
        const expected = createHmac("sha256", config.secret).update(`${timestamp}\n${requestId}\n${raw}`).digest();
        if (!timingSafeEqual(Buffer.from(signature, "hex"), expected)) throw new RequestError(401);
        let body: unknown;
        try { body = JSON.parse(raw); } catch { throw new RequestError(400); }
        if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).length !== 2 || !("action" in body) || body.action !== "wake" ||
          !("workerId" in body) || body.workerId !== config.workerId) throw new RequestError(400);
        for (const [id, expiresAt] of seen) if (expiresAt < now) seen.delete(id);
        const nonce = requestId.toLowerCase();
        if (seen.has(nonce)) throw new RequestError(409);
        // Never evict a live nonce: overload must not reopen the replay window.
        if (seen.size >= MAX_REPLAY_ENTRIES) throw new RequestError(429);
        seen.set(nonce, Number(timestamp) + AUTH_WINDOW_MS);
        requireAdmission();
        await wake.persist();
        // A control failure during fsync must not become a successful delivery ACK.
        requireAdmission();
        scheduleWake();
        response.writeHead(202, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ wakeProtocol: WAKE_PROTOCOL, durable: true }));
      } catch (error) {
        request.resume();
        response.writeHead(error instanceof RequestError ? error.status : 503, { "cache-control": "no-store", connection: "close", ...(error instanceof RequestError && error.retryAfterSeconds ? { "retry-after": String(error.retryAfterSeconds) } : {}) }).end();
      }
    })();
  };
  return {
    handle,
    close() {
      closed = true;
      if (wakeTimer) clearTimeout(wakeTimer);
      wakeTimer = undefined;
      seen.clear();
    },
  };
}
