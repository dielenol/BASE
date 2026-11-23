import { parseProgress, parseUsage, type RuntimeProgress, type TokenUsage } from "./progress.js";
export interface AgentJob {
  id: string;
  userId: string;
  generation: number;
  deadlineAt: string;
  context: unknown;
  toolToken: string;
  mcpUrl: string;
  kind?: "today_digest" | "chat_turn";
  conversationId?: string | null;
  prompt?: string | null;
  runtimeThreadId?: string | null;
  lastCommittedTurnId?: string | null;
  runtimeHostId?: string | null;
  runtimeUsageBaseline?: TokenUsage | null;
}

export interface AgentResult {
  summary: string;
  recommendations: { taskId: string; reason: string }[];
  safetyWarnings: string[];
  sourceIds?: string[];
  actionIds?: string[];
  /** An MCP draft forwarded to the server, never accepted from model JSON. */
  thinkingProposal?: Record<string, unknown>;
}
export function isThinkingContext(context: unknown): context is Record<string, unknown> {
  return Boolean(context && typeof context === "object" && "scope" in context && context.scope === "thinking");
}

export interface RuntimeBinding { threadId: string; turnId: string; usageTotal?: TokenUsage }
export interface RuntimeEnvelope { result: AgentResult; runtimeBinding?: RuntimeBinding; progress?: RuntimeProgress }
export interface ChatRuntimeResult extends RuntimeEnvelope { runtimeBinding: RuntimeBinding }
export type RuntimeResult = AgentResult | RuntimeEnvelope;

export function parseRuntimeResult(value: unknown): RuntimeResult {
  if (value && typeof value === "object" && "result" in value) {
    if (Object.keys(value).some((key) => !["result", "runtimeBinding", "progress"].includes(key))) throw new WorkerError("INVALID_RESULT");
    const binding = "runtimeBinding" in value ? value.runtimeBinding : undefined;
    if (binding !== undefined && (!binding || typeof binding !== "object" || Array.isArray(binding) || Object.keys(binding).some((key) => !["threadId", "turnId", "usageTotal"].includes(key)) ||
      !("threadId" in binding) || typeof binding.threadId !== "string" || !binding.threadId || binding.threadId.length > 200 ||
      !("turnId" in binding) || typeof binding.turnId !== "string" || !binding.turnId || binding.turnId.length > 200)) throw new WorkerError("INVALID_RESULT");
    if (binding && "usageTotal" in binding) parseUsage(binding.usageTotal);
    return { result: parseResult(value.result, true), ...(binding ? { runtimeBinding: binding as RuntimeBinding } : {}), ...("progress" in value ? { progress: parseProgress(value.progress) } : {}) };
  }
  return parseResult(value);
}

export type ErrorCode = "RUNTIME_FAILED" | "INVALID_RESULT" | "DEADLINE_EXCEEDED" | "LEASE_LOST" | "WORKER_SHUTDOWN";

export class WorkerError extends Error {
  constructor(readonly code: ErrorCode) { super(code); }
}

export function parseResult(value: unknown, allowThinkingProposal = false): AgentResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerError("INVALID_RESULT");
  const object = value as Record<string, unknown>;
  const text = (entry: unknown, max: number) => typeof entry === "string" && entry.trim().length > 0 && entry.length <= max;
  const keys = ["summary", "recommendations", "safetyWarnings", "sourceIds", "actionIds"];
  if (allowThinkingProposal) keys.push("thinkingProposal");
  if (Object.keys(object).some((key) => !keys.includes(key)) ||
    !text(object.summary, 4000) || !Array.isArray(object.recommendations) || object.recommendations.length > 3 ||
    !Array.isArray(object.safetyWarnings) || object.safetyWarnings.length > 10 || object.safetyWarnings.some((entry) => !text(entry, 1000))) {
    throw new WorkerError("INVALID_RESULT");
  }
  if (Object.hasOwn(object, "thinkingProposal")) {
    parseThinkingProposal(object.thinkingProposal);
    if ((object.recommendations as unknown[]).length || (object.sourceIds as unknown[] | undefined)?.length || (object.actionIds as unknown[] | undefined)?.length ||
      Buffer.byteLength(JSON.stringify(value), "utf8") > 65_536) throw new WorkerError("INVALID_RESULT");
  }
  for (const [key, maxItems, maxLength] of [["sourceIds", 40, 250], ["actionIds", 8, 200]] as const) {
    const entries = object[key] === undefined ? [] : object[key];
    if (!Array.isArray(entries) || entries.length > maxItems || entries.some((entry) => !text(entry, maxLength)) || new Set(entries).size !== entries.length) throw new WorkerError("INVALID_RESULT");
  }
  const ids = new Set<string>();
  for (const entry of object.recommendations) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || Object.keys(entry).some((key) => !["taskId", "reason"].includes(key)) ||
      !text(entry.taskId, 200) || !text(entry.reason, 2000) || ids.has(entry.taskId)) throw new WorkerError("INVALID_RESULT");
    ids.add(entry.taskId);
  }
  return { ...object, sourceIds: object.sourceIds ?? [], actionIds: object.actionIds ?? [] } as unknown as AgentResult;
}

export function parseThinkingProposal(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    !("thoughts" in value) || !Array.isArray(value.thoughts) ||
    !("relations" in value) || !Array.isArray(value.relations) ||
    Buffer.byteLength(JSON.stringify(value), "utf8") > 65_536) throw new WorkerError("INVALID_RESULT");
  // Exact validation belongs to the same server schema that defines the MCP tool.
  return value as Record<string, unknown>;
}

export function parseJob(value: unknown, baseUrl: string): AgentJob {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerError("RUNTIME_FAILED");
  const job = value as AgentJob;
  const mcp = new URL(job.mcpUrl);
  if (typeof job.id !== "string" || !job.id || typeof job.userId !== "string" || !job.userId ||
    !Number.isSafeInteger(job.generation) || job.generation < 1 || !Number.isFinite(Date.parse(job.deadlineAt)) ||
    typeof job.toolToken !== "string" || !job.toolToken || !Object.hasOwn(job, "context") ||
    mcp.origin !== new URL(baseUrl).origin || mcp.pathname !== "/api/agent/mcp" || mcp.search || mcp.hash || mcp.username || mcp.password) {
    throw new WorkerError("RUNTIME_FAILED");
  }
  if (job.kind !== undefined && job.kind !== "today_digest" && job.kind !== "chat_turn") throw new WorkerError("RUNTIME_FAILED");
  if (job.kind === "chat_turn") {
    const anchor = [job.runtimeThreadId, job.lastCommittedTurnId, job.runtimeHostId];
    if (typeof job.prompt !== "string" || !job.prompt.trim() || job.prompt.length > 4000 || typeof job.conversationId !== "string" || !job.conversationId ||
      anchor.some((entry) => entry != null && (typeof entry !== "string" || !entry || entry.length > 200)) ||
      anchor.some((entry) => entry != null) && !anchor.every((entry) => entry != null)) throw new WorkerError("RUNTIME_FAILED");
  }
  if (job.runtimeUsageBaseline != null) parseUsage(job.runtimeUsageBaseline);
  return job;
}
