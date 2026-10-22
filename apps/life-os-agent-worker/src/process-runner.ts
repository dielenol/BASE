import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerConfig } from "./config.js";
import { ensureAppCodexHome } from "./codex-home.js";
import { authEnvironment } from "./codex-cli.js";
import { parseProgress, type ProgressCallback } from "./progress.js";
import { parseRuntimeResult, WorkerError, type AgentJob, type RuntimeResult } from "./contracts.js";

export function childEnvironment(config: WorkerConfig, job: AgentJob, home: string): NodeJS.ProcessEnv {
  return {
    ...authEnvironment(home, config.codexHome),
    ...(config.authMode === "api-key" && config.apiKey ? { CODEX_API_KEY: config.apiKey } : {}),
    BASE_AGENT_TOOL_TOKEN: job.toolToken,
  };
}

/** A fixture command can only be injected by code; no runtime environment flag selects it. */
export interface ProcessOptions {
  command?: string;
  args?: string[];
  terminationGraceMs?: number;
  onSpawn?: (pid: number) => void;
}

export async function runIsolatedProcess(config: WorkerConfig, job: AgentJob, signal: AbortSignal, onProgressOrOptions: ProgressCallback | ProcessOptions = {}, fixtureOptions: ProcessOptions = {}): Promise<RuntimeResult> {
  const options = typeof onProgressOrOptions === "function" ? fixtureOptions : onProgressOrOptions;
  const onProgress = typeof onProgressOrOptions === "function" ? onProgressOrOptions : undefined;
  await ensureAppCodexHome(config.codexHome);
  const home = await mkdtemp(join(tmpdir(), "life-os-agent-"));
  try {
    await Promise.all([mkdir(join(home, "codex")), mkdir(join(home, "tmp")), mkdir(join(home, "work"))]);
    if (signal.aborted) throw signal.reason;
    return await new Promise<RuntimeResult>((resolve, reject) => {
      const child = spawn(options.command ?? process.execPath, options.args ?? [fileURLToPath(new URL("./runtime-entry.js", import.meta.url))], {
        cwd: join(home, "work"), env: childEnvironment(config, job, home), detached: true, stdio: ["pipe", "pipe", "ignore"],
      });
      let buffer = Buffer.alloc(0);
      let output: RuntimeResult | undefined;
      let lastRevision = 0;
      let bytes = 0;
      let failure: unknown;
      let killTimer: NodeJS.Timeout | undefined;
      const killGroup = (signalName: NodeJS.Signals) => {
        if (child.pid) {
          try { process.kill(-child.pid, signalName); } catch { /* Already exited. */ }
        }
      };
      const stop = (error: unknown) => {
        if (failure) return;
        failure = error;
        killGroup("SIGTERM");
        killTimer = setTimeout(() => killGroup("SIGKILL"), options.terminationGraceMs ?? 10_000);
      };
      const abort = () => stop(signal.reason instanceof WorkerError ? signal.reason : new WorkerError("WORKER_SHUTDOWN"));
      signal.addEventListener("abort", abort, { once: true });
      const line = (data: Buffer) => {
        if (data.length > 128 * 1024 || output) throw new WorkerError("INVALID_RESULT");
        const value: unknown = JSON.parse(data.toString("utf8"));
        if (value && typeof value === "object" && "type" in value) {
          if (value.type === "progress" && "progress" in value && Object.keys(value).length === 2) {
            const progress = parseProgress(value.progress);
            if (progress.revision <= lastRevision) throw new WorkerError("INVALID_RESULT");
            lastRevision = progress.revision;
            onProgress?.(progress);
          } else if (value.type === "result" && "output" in value && Object.keys(value).length === 2) output = parseRuntimeResult(value.output);
          else throw new WorkerError("INVALID_RESULT");
        } else output = parseRuntimeResult(value);
      };
      child.stdout.on("data", (data: Buffer) => {
        if (failure || signal.aborted) return;
        bytes += data.length;
        if (bytes > 4 * 1024 * 1024) { stop(new WorkerError("INVALID_RESULT")); return; }
        buffer = Buffer.concat([buffer, data]);
        try {
          for (;;) {
            const newline = buffer.indexOf(10);
            if (newline < 0) break;
            line(buffer.subarray(0, newline));
            buffer = buffer.subarray(newline + 1);
          }
          if (buffer.length > 128 * 1024) throw new WorkerError("INVALID_RESULT");
        } catch { stop(new WorkerError("INVALID_RESULT")); }
      });
      child.on("error", () => { failure = new WorkerError("RUNTIME_FAILED"); });
      child.on("exit", () => killGroup("SIGKILL"));
      child.stdin.on("error", () => { /* An early child exit is handled by close. */ });
      child.on("close", (code) => {
        signal.removeEventListener("abort", abort);
        if (killTimer) clearTimeout(killTimer);
        // Descendants must not outlive a finished runtime, including an early SIGTERM exit.
        killGroup("SIGKILL");
        if (failure) { reject(failure); return; }
        if (code !== 0) { reject(new WorkerError("RUNTIME_FAILED")); return; }
        try {
          if (buffer.length) line(buffer);
          if (!output) throw new WorkerError("INVALID_RESULT");
          resolve(output);
        }
        catch { reject(new WorkerError("INVALID_RESULT")); }
      });
      if (child.pid) options.onSpawn?.(child.pid);
      child.stdin.end(JSON.stringify({ authMode: config.authMode, workerId: config.workerId, context: job.context, mcpUrl: job.mcpUrl, kind: job.kind ?? "today_digest", prompt: job.prompt, conversationId: job.conversationId, runtimeThreadId: job.runtimeThreadId, lastCommittedTurnId: job.lastCommittedTurnId, runtimeHostId: job.runtimeHostId, runtimeUsageBaseline: job.runtimeUsageBaseline, ...(config.model ? { model: config.model } : {}) }));
      if (signal.aborted) abort();
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}
