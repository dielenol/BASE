import { spawn } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { WorkerConfig } from "./config.js";
import { ensureAppCodexHome } from "./codex-home.js";
import { authEnvironment } from "./codex-cli.js";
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

export async function runIsolatedProcess(config: WorkerConfig, job: AgentJob, signal: AbortSignal, options: ProcessOptions = {}): Promise<RuntimeResult> {
  await ensureAppCodexHome(config.codexHome);
  const home = await mkdtemp(join(tmpdir(), "life-os-agent-"));
  try {
    await Promise.all([mkdir(join(home, "codex")), mkdir(join(home, "tmp")), mkdir(join(home, "work"))]);
    if (signal.aborted) throw signal.reason;
    return await new Promise<RuntimeResult>((resolve, reject) => {
      const child = spawn(options.command ?? process.execPath, options.args ?? [fileURLToPath(new URL("./runtime-entry.js", import.meta.url))], {
        cwd: join(home, "work"), env: childEnvironment(config, job, home), detached: true, stdio: ["pipe", "pipe", "ignore"],
      });
      const output: Buffer[] = [];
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
      child.stdout.on("data", (data: Buffer) => {
        bytes += data.length;
        if (bytes > 64 * 1024) { stop(new WorkerError("INVALID_RESULT")); return; }
        output.push(data);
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
        try { resolve(parseRuntimeResult(JSON.parse(Buffer.concat(output).toString("utf8")) as unknown)); }
        catch { reject(new WorkerError("INVALID_RESULT")); }
      });
      if (child.pid) options.onSpawn?.(child.pid);
      child.stdin.end(JSON.stringify({ authMode: config.authMode, workerId: config.workerId, context: job.context, mcpUrl: job.mcpUrl, kind: job.kind ?? "today_digest", prompt: job.prompt, conversationId: job.conversationId, runtimeThreadId: job.runtimeThreadId, lastCommittedTurnId: job.lastCommittedTurnId, runtimeHostId: job.runtimeHostId, ...(config.model ? { model: config.model } : {}) }));
      if (signal.aborted) abort();
    });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}
