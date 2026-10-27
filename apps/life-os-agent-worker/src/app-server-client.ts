import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { WorkerError } from "./contracts.js";
import { resolveCodexCli } from "./codex-cli.js";

export interface RpcNotification { method: string; params?: unknown }
export interface RpcOptions {
  env: NodeJS.ProcessEnv;
  cwd: string;
  configArgs?: string[];
  signal?: AbortSignal;
  onNotification?: (notification: RpcNotification) => void;
  onFailure?: () => void;
  command?: string;
  args?: string[];
  timeoutMs?: number;
}
interface Pending { resolve: (value: unknown) => void; reject: (error: unknown) => void; timer: NodeJS.Timeout }

/** Pinned Codex app-server's JSONL stdio protocol; never expose raw errors or stderr. */
export class AppServerClient {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private buffer = Buffer.alloc(0);
  private receivedBytes = 0;
  private failed = false;
  private readonly closed: Promise<void>;
  private readonly abort: () => void;

  constructor(private readonly options: RpcOptions) {
    this.child = spawn(options.command ?? resolveCodexCli(), options.args ?? ["app-server", "--stdio", "--strict-config", ...(options.configArgs ?? [])], {
      cwd: options.cwd, env: options.env, stdio: ["pipe", "pipe", "pipe"],
    });
    this.closed = new Promise((resolve) => this.child.once("close", () => resolve()));
    this.child.stderr.resume();
    this.child.stdin.on("error", () => this.fail());
    this.child.on("error", () => this.fail());
    this.child.on("exit", () => this.fail());
    this.child.stdout.on("data", (chunk: Buffer) => this.receive(chunk));
    this.abort = () => this.fail();
    options.signal?.addEventListener("abort", this.abort, { once: true });
    if (options.signal?.aborted) this.fail();
  }

  private receive(chunk: Buffer) {
    if (this.failed) return;
    this.receivedBytes += chunk.length;
    if (this.receivedBytes > 4 * 1024 * 1024 || this.buffer.length + chunk.length > 1024 * 1024) { this.fail(); return; }
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const newline = this.buffer.indexOf(10);
      if (newline < 0) break;
      const line = this.buffer.subarray(0, newline).toString("utf8");
      this.buffer = this.buffer.subarray(newline + 1);
      try {
        const value = JSON.parse(line) as Record<string, unknown>;
        if (!value || typeof value !== "object" || Array.isArray(value)) { this.fail(); return; }
        if (typeof value.method === "string") {
          if (value.id !== undefined) {
            // No approvals, credential refresh, shell, elicitation or dynamic tools are delegated to clients.
            this.child.stdin.write(JSON.stringify({ id: value.id, error: { code: -32601, message: "Client requests are disabled" } }) + "\n");
            this.fail(); return;
          }
          this.options.onNotification?.({ method: value.method, ...(Object.hasOwn(value, "params") ? { params: value.params } : {}) });
        } else if (typeof value.id === "number") {
          const pending = this.pending.get(value.id);
          if (!pending) continue;
          clearTimeout(pending.timer);
          this.pending.delete(value.id);
          if (Object.hasOwn(value, "error") || !Object.hasOwn(value, "result")) pending.reject(new WorkerError("RUNTIME_FAILED"));
          else pending.resolve(value.result);
        } else { this.fail(); return; }
      } catch { this.fail(); return; }
    }
  }

  private fail() {
    if (this.failed) return;
    this.failed = true;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new WorkerError("RUNTIME_FAILED")); }
    this.pending.clear();
    this.options.onFailure?.();
    this.child.kill("SIGTERM");
  }

  call(method: string, params: unknown, timeoutMs = this.options.timeoutMs ?? 10_000, options: { fatalTimeout?: boolean } = {}): Promise<unknown> {
    if (this.failed) return Promise.reject(new WorkerError("RUNTIME_FAILED"));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new WorkerError("RUNTIME_FAILED"));
        if (options.fatalTimeout !== false) this.fail();
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ id, method, params }) + "\n");
    });
  }

  notify(method: string) {
    if (this.failed) throw new WorkerError("RUNTIME_FAILED");
    this.child.stdin.write(JSON.stringify({ method }) + "\n");
  }

  async initialize() {
    await this.call("initialize", { clientInfo: { name: "life-os-agent-worker", title: "BASE", version: "0.1.0" }, capabilities: { experimentalApi: false, requestAttestation: false } });
    this.notify("initialized");
  }

  async close() {
    this.options.signal?.removeEventListener("abort", this.abort);
    this.fail();
    const kill = setTimeout(() => this.child.kill("SIGKILL"), 1000);
    try { await this.closed; } finally { clearTimeout(kill); }
  }
}

export function parseAccountMode(value: unknown): "chatgpt" | "apiKey" | "none" | "unsupported" {
  if (!value || typeof value !== "object" || !("account" in value)) throw new WorkerError("RUNTIME_FAILED");
  const account = value.account;
  if (account === null) return "none";
  if (!account || typeof account !== "object" || !("type" in account)) throw new WorkerError("RUNTIME_FAILED");
  return account.type === "chatgpt" ? "chatgpt" : account.type === "apiKey" ? "apiKey" : "unsupported";
}
