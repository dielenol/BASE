import { setTimeout as sleep } from "node:timers/promises";
import type { WorkerConfig } from "./config.js";
import { isAuthReady } from "./auth-status.js";
import { ControlRequestError, type ControlClient } from "./control-client.js";
import { parseProgress, type ProgressCallback, type RuntimeProgress } from "./progress.js";
import { isThinkingContext, WorkerError, type AgentJob, type RuntimeResult } from "./contracts.js";
import { runIsolatedProcess } from "./process-runner.js";
import { createWakeSignal, IDLE_POLL_MS, RECOVERY_POLL_MS, type WakeSignal } from "./wake-signal.js";

export type Runtime = (config: WorkerConfig, job: AgentJob, signal: AbortSignal, onProgress?: ProgressCallback) => Promise<RuntimeResult>;
export interface SupervisorState { stopping: boolean; controlHealthy: boolean; active: boolean; retryNotBefore?: number }

export async function executeJob(config: WorkerConfig, client: ControlClient, job: AgentJob, shutdown: AbortSignal,
  runtime: Runtime = runIsolatedProcess, heartbeatMs = 10_000): Promise<void> {
  const abort = new AbortController();
  const heartbeatStop = new AbortController();
  let active = true;
  let latestProgress: RuntimeProgress | undefined;
  let enqueuedRevision = 0;
  let progressWrites = Promise.resolve();
  let progressTimer: NodeJS.Timeout | undefined;
  let lastWriteAt = 0;
  const containsSecret = (value: unknown) => {
    const serialized = JSON.stringify(value);
    return [config.apiKey, config.secret, job.toolToken].some((secret) => typeof secret === "string" && secret.length > 0 && serialized.includes(secret));
  };
  const enqueueProgress = () => {
    if (progressTimer) { clearTimeout(progressTimer); progressTimer = undefined; }
    if (!client.progress || !latestProgress || abort.signal.aborted || latestProgress.revision <= enqueuedRevision) return;
    const snapshot = latestProgress;
    enqueuedRevision = snapshot.revision;
    lastWriteAt = Date.now();
    progressWrites = progressWrites.then(async () => {
      if (!abort.signal.aborted) await client.progress!(job, snapshot);
    }).catch(() => { abort.abort(new WorkerError("LEASE_LOST")); });
  };
  const onProgress: ProgressCallback = (value) => {
    if (!active || abort.signal.aborted) return;
    try {
      const progress = parseProgress(value);
      if (containsSecret(progress)) throw new WorkerError("INVALID_RESULT");
      if (latestProgress && progress.revision <= latestProgress.revision) return;
      latestProgress = progress;
      if (!client.progress) return;
      const delay = 750 - (Date.now() - lastWriteAt);
      if (delay <= 0) enqueueProgress();
      else progressTimer ??= setTimeout(enqueueProgress, delay);
    } catch { abort.abort(new WorkerError("INVALID_RESULT")); }
  };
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
    const output = await runtime(config, job, abort.signal, onProgress);
    if ("result" in output && output.progress) onProgress(output.progress);
    active = false;
    enqueueProgress();
    await progressWrites;
    const { result, runtimeBinding } = "result" in output ? output : { result: output, runtimeBinding: undefined };
    if ((job.kind === "chat_turn") !== Boolean(runtimeBinding) || isThinkingContext(job.context) !== Boolean(result.thinkingProposal)) {
      throw new WorkerError("INVALID_RESULT");
    }
    heartbeatStop.abort();
    await heartbeats;
    if (abort.signal.aborted) throw abort.signal.reason;
    if (containsSecret(output)) throw new WorkerError("INVALID_RESULT");
    // Renew/check ownership before submission, also for a sub-10-second run.
    try {
      if (!await client.heartbeat(job)) throw new WorkerError("LEASE_LOST");
    } catch { throw new WorkerError("LEASE_LOST"); }
    if (abort.signal.aborted) throw abort.signal.reason;
    if (latestProgress) await client.complete(job, result, runtimeBinding, latestProgress);
    else if (runtimeBinding) await client.complete(job, result, runtimeBinding);
    else await client.complete(job, result);
  } catch (error) {
    active = false;
    if (progressTimer) clearTimeout(progressTimer);
    await progressWrites;
    const code = error instanceof WorkerError ? error.code : "RUNTIME_FAILED";
    if (latestProgress) await client.fail(job, code, latestProgress).catch(() => {});
    else await client.fail(job, code).catch(() => {});
  } finally {
    active = false;
    if (progressTimer) clearTimeout(progressTimer);
    clearTimeout(deadline);
    heartbeatStop.abort();
    await heartbeats;
    shutdown.removeEventListener("abort", onShutdown);
  }
}

export async function runSupervisor(config: WorkerConfig, client: ControlClient, shutdown: AbortSignal,
  state: SupervisorState, runtime: Runtime = runIsolatedProcess, authReady: (config: WorkerConfig) => Promise<boolean> = isAuthReady,
  wake: WakeSignal = createWakeSignal()): Promise<void> {
  let failures = 0;
  let recoveryUntil = wake.isPending() ? Date.now() + 10 * 60_000 : 0;
  let observedEpoch = wake.epoch();
  state.controlHealthy = false;
  delete state.retryNotBefore;
  try {
    while (!shutdown.aborted) {
      let pollMs = IDLE_POLL_MS;
      let retryFloor = false;
      const epoch = wake.epoch();
      if (epoch !== observedEpoch) { recoveryUntil = Date.now() + 10 * 60_000; observedEpoch = epoch; }
      try {
        if (!await authReady(config)) throw new ControlRequestError(401, 15 * 60_000);
        if (shutdown.aborted) break;
        const job = await client.claim();
        failures = 0;
        state.controlHealthy = true;
        delete state.retryNotBefore;
        if (job) {
          recoveryUntil = Date.now() + 10 * 60_000;
          state.active = true;
          await executeJob(config, client, job, shutdown, runtime);
          state.active = false;
          // Drain committed work immediately; only a successful empty claim permits sleep.
          continue;
        }
        if (client.queueIdle === false) {
          recoveryUntil = Date.now() + 10 * 60_000;
          pollMs = RECOVERY_POLL_MS;
        } else {
          await wake.clear(epoch);
          recoveryUntil = 0;
        }
      } catch (error) {
        state.controlHealthy = false;
        state.active = false;
        failures += 1;
        const cap = Date.now() < recoveryUntil ? 60_000 : IDLE_POLL_MS;
        pollMs = Math.min(cap, 30_000 * 2 ** Math.min(failures - 1, 7));
        if (error instanceof ControlRequestError) {
          const authOrQuota = [401, 403, 426, 429].includes(error.status ?? 0);
          pollMs = Math.max(pollMs, error.retryAfterMs, authOrQuota ? 15 * 60_000 : 0);
        }
        // A wake remains pending, but cannot defeat the outage/rate-limit retry floor.
        retryFloor = true;
        state.retryNotBefore = Date.now() + pollMs;
      }
      if (!shutdown.aborted) {
        if (retryFloor) await createWakeSignal().wait(pollMs, shutdown);
        else await wake.wait(pollMs, shutdown);
      }
    }
  } finally {
    delete state.retryNotBefore;
    state.controlHealthy = false;
    state.active = false;
    state.stopping = true;
  }
}
