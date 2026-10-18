import { setTimeout as sleep } from "node:timers/promises";
import type { WorkerConfig } from "./config.js";
import { isAuthReady } from "./auth-status.js";
import type { ControlClient } from "./control-client.js";
import { WorkerError, type AgentJob, type RuntimeResult } from "./contracts.js";
import { runIsolatedProcess } from "./process-runner.js";

export type Runtime = (config: WorkerConfig, job: AgentJob, signal: AbortSignal) => Promise<RuntimeResult>;
export interface SupervisorState { stopping: boolean; controlHealthy: boolean; active: boolean }

export async function executeJob(config: WorkerConfig, client: ControlClient, job: AgentJob, shutdown: AbortSignal,
  runtime: Runtime = runIsolatedProcess, heartbeatMs = 10_000): Promise<void> {
  const abort = new AbortController();
  const heartbeatStop = new AbortController();
  const onShutdown = () => abort.abort(new WorkerError("WORKER_SHUTDOWN"));
  shutdown.addEventListener("abort", onShutdown, { once: true });
  if (shutdown.aborted) onShutdown();
  const remaining = Math.min(180_000, Date.parse(job.deadlineAt) - Date.now());
  const deadline = setTimeout(() => abort.abort(new WorkerError("DEADLINE_EXCEEDED")), Math.max(0, remaining));
  if (remaining <= 0) abort.abort(new WorkerError("DEADLINE_EXCEEDED"));
  const heartbeats = (async () => {
    while (!heartbeatStop.signal.aborted && !abort.signal.aborted) {
      try { await sleep(heartbeatMs, undefined, { signal: heartbeatStop.signal }); }
      catch { break; }
      try {
        if (!await client.heartbeat(job)) abort.abort(new WorkerError("LEASE_LOST"));
      } catch { abort.abort(new WorkerError("LEASE_LOST")); }
    }
  })();
  try {
    if (abort.signal.aborted) throw abort.signal.reason;
    const output = await runtime(config, job, abort.signal);
    const { result, runtimeBinding } = "result" in output ? output : { result: output, runtimeBinding: undefined };
    if ((job.kind === "chat_turn") !== Boolean(runtimeBinding)) throw new WorkerError("INVALID_RESULT");
    heartbeatStop.abort();
    await heartbeats;
    if (abort.signal.aborted) throw abort.signal.reason;
    const serialized = JSON.stringify(output);
    if ([config.apiKey, config.secret, job.toolToken].some((secret) => typeof secret === "string" && secret.length > 0 && serialized.includes(secret))) throw new WorkerError("INVALID_RESULT");
    // Renew/check ownership before submission, also for a sub-10-second run.
    try {
      if (!await client.heartbeat(job)) throw new WorkerError("LEASE_LOST");
    } catch { throw new WorkerError("LEASE_LOST"); }
    if (abort.signal.aborted) throw abort.signal.reason;
    if (runtimeBinding) await client.complete(job, result, runtimeBinding);
    else await client.complete(job, result);
  } catch (error) {
    const code = error instanceof WorkerError ? error.code : "RUNTIME_FAILED";
    await client.fail(job, code).catch(() => {});
  } finally {
    clearTimeout(deadline);
    heartbeatStop.abort();
    await heartbeats;
    shutdown.removeEventListener("abort", onShutdown);
  }
}

export async function runSupervisor(config: WorkerConfig, client: ControlClient, shutdown: AbortSignal,
  state: SupervisorState, runtime: Runtime = runIsolatedProcess, authReady: (config: WorkerConfig) => Promise<boolean> = isAuthReady): Promise<void> {
  while (!shutdown.aborted) {
    try {
      if (!await authReady(config)) {
        state.controlHealthy = false;
        await sleep(5000, undefined, { signal: shutdown }).catch(() => {});
        continue;
      }
      if (shutdown.aborted) break;
      const job = await client.claim();
      state.controlHealthy = true;
      if (job) {
        state.active = true;
        await executeJob(config, client, job, shutdown, runtime);
        state.active = false;
      }
    } catch {
      state.controlHealthy = false;
      state.active = false;
    }
    if (!shutdown.aborted) await sleep(5000, undefined, { signal: shutdown }).catch(() => {});
  }
  state.stopping = true;
}
