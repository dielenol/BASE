import { createHmac, randomUUID } from "node:crypto";
import { IDLE_POLL_MS, RECOVERY_POLL_MS, WAKE_PROTOCOL } from "./wake-signal.js";
import type { RuntimeProgress } from "./progress.js";
import type { WorkerConfig } from "./config.js";
import { parseJob, WorkerError, type AgentJob, type AgentResult, type ErrorCode, type RuntimeBinding } from "./contracts.js";

type ServerFailureCode = "runtime_failed" | "runtime_timeout" | "invalid_result" | "worker_shutdown";

// Keep internal lifecycle errors separate from the server's public failure contract.
const SERVER_FAILURE_CODES: Record<ErrorCode, ServerFailureCode> = {
  RUNTIME_FAILED: "runtime_failed",
  INVALID_RESULT: "invalid_result",
  DEADLINE_EXCEEDED: "runtime_timeout",
  WORKER_SHUTDOWN: "worker_shutdown",
  LEASE_LOST: "runtime_failed",
};

export function signedHeaders(rawBody: string, secret: string, timestamp = String(Date.now()), requestId = randomUUID()) {
  return {
    "content-type": "application/json",
    "x-agent-timestamp": timestamp,
    "x-agent-request-id": requestId,
    "x-agent-signature": createHmac("sha256", secret).update(`${timestamp}\n${requestId}\n${rawBody}`).digest("hex"),
  };
}

export async function boundedJson(response: Response, maxBytes = 256 * 1024): Promise<unknown> {
  if (!response.ok || !response.body) throw new WorkerError("RUNTIME_FAILED");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) throw new WorkerError("RUNTIME_FAILED");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class ControlRequestError extends WorkerError {
  constructor(readonly status?: number, readonly retryAfterMs = 0) { super("RUNTIME_FAILED"); }
}

function retryAfterMs(value: string | null): number {
  if (!value) return 0;
  const milliseconds = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
}

export interface ControlClient {
  readonly idlePollMs?: number;
  readonly queueIdle?: boolean;
  claim(): Promise<AgentJob | null>;
  heartbeat(job: AgentJob): Promise<boolean>;
  complete(job: AgentJob, result: AgentResult, runtimeBinding?: RuntimeBinding, progress?: RuntimeProgress): Promise<void>;
  progress?(job: AgentJob, progress: RuntimeProgress): Promise<void>;
  fail(job: AgentJob, errorCode: ErrorCode, progress?: RuntimeProgress): Promise<void>;
}

export function createControlClient(config: WorkerConfig, fetcher: typeof fetch = fetch): ControlClient {
  let idlePollMs = IDLE_POLL_MS;
  let queueIdle = true;
  const request = async (body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const rawBody = JSON.stringify({ ...body, workerId: config.workerId });
    try {
      const response = await fetcher(`${config.baseUrl}/api/internal/agent-worker`, {
        method: "POST", headers: { ...signedHeaders(rawBody, config.secret), "x-agent-wake-protocol": String(WAKE_PROTOCOL) }, body: rawBody,
        redirect: "error", signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new ControlRequestError(response.status, retryAfterMs(response.headers.get("retry-after")));
      }
      const parsed = await boundedJson(response);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new WorkerError("RUNTIME_FAILED");
      return parsed as Record<string, unknown>;
    } catch (error) { throw error instanceof ControlRequestError ? error : new ControlRequestError(); }
  };
  const acknowledgedRun = (response: Record<string, unknown>, statuses: string[]) => {
    const run = response.run;
    if (!run || typeof run !== "object" || !("status" in run) || !statuses.includes(String(run.status))) throw new WorkerError("RUNTIME_FAILED");
    return run;
  };
  const identity = (job: AgentJob) => ({ id: job.id, generation: job.generation });
  return {
    get idlePollMs() { return idlePollMs; },
    get queueIdle() { return queueIdle; },
    async claim() {
      idlePollMs = IDLE_POLL_MS;
      const response = await request({ action: "claim" });
      if (response.wakeProtocol !== WAKE_PROTOCOL || typeof response.queueIdle !== "boolean" ||
        response.idlePollMs !== (response.queueIdle ? IDLE_POLL_MS : RECOVERY_POLL_MS)) throw new ControlRequestError(426, 15 * 60_000);
      queueIdle = response.queueIdle;
      idlePollMs = response.idlePollMs;
      if (response.job !== null) return parseJob(response.job, config.baseUrl);
      return null;
    },
    async heartbeat(job) {
      const response = await request({ action: "heartbeat", ...identity(job) });
      if (typeof response.continue !== "boolean") throw new WorkerError("RUNTIME_FAILED");
      return response.continue;
    },
    async progress(job, progress) {
      const response = await request({ action: "progress", ...identity(job), progress });
      const run = acknowledgedRun(response, ["running"]);
      if (typeof response.accepted !== "boolean" || !("id" in run) || run.id !== job.id || !("generation" in run) || run.generation !== job.generation) throw new WorkerError("RUNTIME_FAILED");
    },
    async complete(job, result, runtimeBinding, progress) { acknowledgedRun(await request({ action: "complete", ...identity(job), result, ...(runtimeBinding ? { runtimeBinding } : {}), ...(progress ? { progress } : {}) }), ["succeeded"]); },
    async fail(job, errorCode, progress) { acknowledgedRun(await request({ action: "fail", ...identity(job), errorCode: SERVER_FAILURE_CODES[errorCode], ...(progress ? { progress } : {}) }), ["queued", "failed", "cancelled", "interrupted"]); },
  };
}
