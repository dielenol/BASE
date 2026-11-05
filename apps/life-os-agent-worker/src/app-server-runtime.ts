import { AppServerClient, parseAccountMode, type RpcNotification, type RpcOptions } from "./app-server-client.js";
import { allowedTools, collectResult, OUTPUT_SCHEMA, runtimePrompt, sdkOptions, type RuntimeInput, type RuntimeEvent } from "./sdk-runtime.js";
import { ProgressMeter, type ProgressCallback } from "./progress.js";
import { isThinkingContext, WorkerError, type ChatRuntimeResult } from "./contracts.js";

class EventQueue {
  private values: RuntimeEvent[] = [];
  private wake: (() => void) | undefined;
  private done = false;
  private error: unknown;
  push(value: RuntimeEvent) { if (!this.done) { this.values.push(value); this.wake?.(); } }
  finish() { this.done = true; this.wake?.(); }
  fail(error: unknown) { if (!this.done) { this.error = error; this.done = true; this.wake?.(); } }
  async *events(): AsyncGenerator<RuntimeEvent> {
    for (;;) {
      if (this.error) throw this.error;
      const value = this.values.shift();
      if (value) { yield value; continue; }
      if (this.done) return;
      await new Promise<void>((resolve) => { this.wake = resolve; });
      this.wake = undefined;
    }
  }
}

export function runtimeConfigArgs(input: RuntimeInput): string[] {
  const values: Record<string, string | number | boolean | string[]> = {
    cli_auth_credentials_store: "file", "features.shell_tool": false, "features.shell_snapshot": false,
    project_doc_max_bytes: 0, web_search: "disabled", approval_policy: "never", sandbox_mode: "read-only",
    "mcp_servers.base.url": input.mcpUrl, "mcp_servers.base.bearer_token_env_var": "BASE_AGENT_TOOL_TOKEN",
    "mcp_servers.base.required": true, "mcp_servers.base.enabled_tools": [...allowedTools(input.kind, input.context)],
    "mcp_servers.base.startup_timeout_sec": 10, "mcp_servers.base.tool_timeout_sec": 20,
    ...(input.authMode !== "api-key" ? { forced_login_method: "chatgpt" } : {}),
  };
  return Object.entries(values).flatMap(([key, value]) => ["-c", `${key}=${JSON.stringify(value)}`]);
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerError("RUNTIME_FAILED");
  return value as Record<string, unknown>;
}
function identifier(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 200) throw new WorkerError("RUNTIME_FAILED");
  return value;
}

async function modelDefault(client: AppServerClient, model: string): Promise<unknown> {
  const cursors = new Set<string>();
  const deadline = Date.now() + 1000;
  let cursor: string | undefined;
  try {
    for (let page = 0; page < 10; page++) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return;
      const response = object(await client.call("model/list", { includeHidden: true, limit: 100, ...(cursor ? { cursor } : {}) }, remaining, { fatalTimeout: false }));
      if (!Array.isArray(response.data)) return;
      const matching = response.data.map(object).find((entry) => entry.model === model);
      if (matching) return matching.defaultReasoningEffort;
      if (typeof response.nextCursor !== "string" || !response.nextCursor || cursors.has(response.nextCursor)) return;
      cursor = response.nextCursor;
      cursors.add(cursor);
    }
  } catch { /* RPC errors and optional lookup timeouts omit metadata; transport failures remain fatal. */ }
}

export async function runAppServer(input: RuntimeInput, signal: AbortSignal,
  fixture: Partial<Pick<RpcOptions, "command" | "args" | "timeoutMs">> = {}, onProgress?: ProgressCallback): Promise<ChatRuntimeResult> {
  if (input.kind !== "chat_turn" || !input.prompt || input.prompt.length > 4000 || !input.conversationId || !input.workerId) throw new WorkerError("RUNTIME_FAILED");
  const anchor = [input.runtimeThreadId, input.lastCommittedTurnId, input.runtimeHostId];
  const scoped = isThinkingContext(input.context);
  if (scoped && anchor.some((entry) => entry != null)) throw new WorkerError("RUNTIME_FAILED");
  if (anchor.some((entry) => entry != null) && (!anchor.every((entry) => typeof entry === "string" && entry.length > 0) || input.runtimeHostId !== input.workerId)) throw new WorkerError("RUNTIME_FAILED");
  const meter = new ProgressMeter(onProgress);
  meter.appBaseline(input.runtimeThreadId ? input.runtimeUsageBaseline ?? null : { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 0 });
  const messages = new Map<string, string>();
  const options = sdkOptions(input, process.env);
  const queue = new EventQueue();
  let threadId = "";
  let turnId = "";
  let startingThread = false;
  const initialSettings: { threadId: unknown; metadata: Record<string, unknown> }[] = [];
  let interrupting: Promise<unknown> | undefined;
  const client = new AppServerClient({
    ...fixture, env: options.codex.env!, cwd: process.cwd(), configArgs: runtimeConfigArgs(input),
    onFailure: () => queue.fail(new WorkerError("RUNTIME_FAILED")),
    onNotification: (notification) => onNotification(notification),
  });
  const onNotification = (notification: RpcNotification) => {
    if (notification.method === "account/rateLimits/updated") { meter.rateLimits(notification.params, true); return; }
    if (notification.method === "thread/settings/updated") {
      const params = object(notification.params);
      if ((!threadId && !startingThread) || (threadId && params.threadId !== threadId)) return;
      const settings = object(params.threadSettings);
      // ThreadSettings uses `effort`; thread/start and thread/fork responses use `reasoningEffort`.
      const metadata = {
        ...(Object.hasOwn(settings, "model") ? { model: settings.model } : {}),
        ...(Object.hasOwn(settings, "effort") ? { reasoningEffort: settings.effort } : {}),
      };
      if (threadId) meter.metadata(metadata);
      else {
        if (initialSettings.length >= 32) throw new WorkerError("RUNTIME_FAILED");
        initialSettings.push({ threadId: params.threadId, metadata });
      }
      return;
    }
    if (!["thread/tokenUsage/updated", "model/rerouted", "item/agentMessage/delta", "item/started", "item/updated", "item/completed", "turn/started", "turn/completed", "error"].includes(notification.method)) return;
    const params = object(notification.params);
    if (notification.method === "error") { queue.fail(new WorkerError("RUNTIME_FAILED")); return; }
    if (params.threadId !== threadId || !threadId) throw new WorkerError("RUNTIME_FAILED");
    if (notification.method === "thread/tokenUsage/updated") {
      if (params.turnId !== turnId || !turnId) throw new WorkerError("RUNTIME_FAILED");
      meter.appUsage(object(params.tokenUsage).total);
      return;
    }
    if (notification.method === "model/rerouted") {
      if (params.turnId !== turnId || !turnId) throw new WorkerError("RUNTIME_FAILED");
      meter.metadata({ model: params.toModel }); return;
    }
    if (notification.method === "item/agentMessage/delta") {
      if (params.turnId !== turnId || !turnId || typeof params.delta !== "string") throw new WorkerError("RUNTIME_FAILED");
      const id = identifier(params.itemId);
      const text = (messages.get(id) ?? "") + params.delta;
      if (Buffer.byteLength(text) > 64 * 1024) throw new WorkerError("INVALID_RESULT");
      messages.set(id, text); meter.message(text); return;
    }
    if (notification.method === "turn/started" || notification.method === "turn/completed") {
      const turn = object(params.turn);
      const id = identifier(turn.id);
      if (turnId && turnId !== id) throw new WorkerError("RUNTIME_FAILED");
      turnId = id;
      meter.timing(turn);
      if (notification.method === "turn/completed") {
        if (turn.status !== "completed" || turn.error != null) { queue.fail(new WorkerError("RUNTIME_FAILED")); return; }
        queue.push({ type: "turn.completed", usage: null });
        queue.finish();
      }
      return;
    }
    if (!turnId || params.turnId !== turnId) throw new WorkerError("RUNTIME_FAILED");
    const item = object(params.item);
    if (["commandExecution", "fileChange", "webSearch", "dynamicToolCall"].includes(String(item.type))) throw new WorkerError("RUNTIME_FAILED");
    const type = notification.method === "item/started" ? "item.started" : notification.method === "item/updated" ? "item.updated" : "item.completed";
    if (item.type === "mcpToolCall") {
      const result = item.result == null ? undefined : object(item.result);
      queue.push({ type, item: {
        id: identifier(item.id), type: "mcp_tool_call", server: identifier(item.server), tool: identifier(item.tool), arguments: item.arguments,
        status: item.status === "inProgress" ? "in_progress" : item.status === "completed" ? "completed" : "failed",
        ...(item.error != null ? { error: { message: "TOOL_FAILED" } } : {}),
        ...(result ? { result: { content: [], structured_content: result.structuredContent } } : {}),
      } });
    } else if (item.type === "agentMessage") {
      messages.delete(String(item.id));
      if (typeof item.text !== "string") throw new WorkerError("INVALID_RESULT");
      queue.push({ type, item: { id: identifier(item.id), type: "agent_message", text: item.text } });
    }
  };
  const abort = () => {
    if (threadId && turnId) interrupting = client.call("turn/interrupt", { threadId, turnId }, 750).catch(() => {});
    else interrupting = client.close();
    queue.fail(new WorkerError("WORKER_SHUTDOWN"));
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    if (signal.aborted) throw new WorkerError("WORKER_SHUTDOWN");
    await client.initialize();
    const accountMode = parseAccountMode(await client.call("account/read", { refreshToken: false }));
    if (input.authMode !== "api-key") {
      if (accountMode !== "chatgpt") throw new WorkerError("RUNTIME_FAILED");
    } else {
      if (accountMode !== "none" && accountMode !== "apiKey" || !options.codex.apiKey) throw new WorkerError("RUNTIME_FAILED");
      const login = object(await client.call("account/login/start", { type: "apiKey", apiKey: options.codex.apiKey }));
      if (login.type !== "apiKey") throw new WorkerError("RUNTIME_FAILED");
    }
    meter.rateLimits(await client.call("account/rateLimits/read", {}).catch(() => null));
    if (signal.aborted) throw new WorkerError("WORKER_SHUTDOWN");
    const policy = { ...(input.model ? { model: input.model } : {}), cwd: process.cwd(), sandbox: "read-only", approvalPolicy: "never", config: options.codex.config };
    startingThread = true;
    const response = object(await client.call(input.runtimeThreadId ? "thread/fork" : "thread/start", {
      ...policy, ...(input.runtimeThreadId ? { threadId: input.runtimeThreadId, lastTurnId: input.lastCommittedTurnId, excludeTurns: true } : { ephemeral: scoped }),
    }));
    threadId = identifier(object(response.thread).id);
    startingThread = false;
    meter.metadata(response);
    // JSONL can deliver the response and settings before the awaiting call resumes.
    for (const settings of initialSettings) if (settings.threadId === threadId) meter.metadata(settings.metadata);
    initialSettings.length = 0;
    if (threadId === input.runtimeThreadId) throw new WorkerError("RUNTIME_FAILED");
    if (signal.aborted) throw new WorkerError("WORKER_SHUTDOWN");
    const telemetry = meter.snapshot().telemetry;
    if (response.reasoningEffort === null && typeof response.model === "string" && telemetry.model === response.model && telemetry.reasoningEffort === null) {
      meter.modelDefault(response.model, await modelDefault(client, response.model));
    }
    if (signal.aborted) throw new WorkerError("WORKER_SHUTDOWN");
    const collected = collectResult(queue.events(), { kind: "chat_turn", context: input.context, meter });
    void collected.catch(() => {});
    const started = object(await client.call("turn/start", {
      threadId, input: [{ type: "text", text: `${runtimePrompt(input.context, input.kind)}\n\nUser request:\n${JSON.stringify(input.prompt)}`, text_elements: [] }],
      sandboxPolicy: { type: "readOnly", networkAccess: false }, approvalPolicy: "never", outputSchema: OUTPUT_SCHEMA,
    }));
    const startedId = identifier(object(started.turn).id);
    if (turnId && turnId !== startedId) throw new WorkerError("RUNTIME_FAILED");
    turnId = startedId;
    const result = await collected;
    if (signal.aborted) throw new WorkerError("WORKER_SHUTDOWN");
    meter.finish(result.summary);
    const usageTotal = meter.usageTotal();
    return { result, runtimeBinding: { threadId, turnId, ...(usageTotal ? { usageTotal } : {}) }, progress: meter.snapshot() };
  } catch (error) {
    meter.finish();
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
    queue.fail(new WorkerError("RUNTIME_FAILED"));
    await interrupting;
    await client.close();
  }
}
