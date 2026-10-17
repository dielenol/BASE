export interface AgentJob {
  id: string;
  userId: string;
  generation: number;
  deadlineAt: string;
  context: unknown;
  toolToken: string;
  mcpUrl: string;
}

export interface AgentResult {
  summary: string;
  recommendations: { taskId: string; reason: string }[];
  safetyWarnings: string[];
}

export type ErrorCode = "RUNTIME_FAILED" | "INVALID_RESULT" | "DEADLINE_EXCEEDED" | "LEASE_LOST" | "WORKER_SHUTDOWN";

export class WorkerError extends Error {
  constructor(readonly code: ErrorCode) { super(code); }
}

export function parseResult(value: unknown): AgentResult {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new WorkerError("INVALID_RESULT");
  const object = value as Record<string, unknown>;
  const text = (entry: unknown, max: number) => typeof entry === "string" && entry.trim().length > 0 && entry.length <= max;
  if (Object.keys(object).some((key) => !["summary", "recommendations", "safetyWarnings"].includes(key)) ||
    !text(object.summary, 4000) || !Array.isArray(object.recommendations) || object.recommendations.length > 3 ||
    !Array.isArray(object.safetyWarnings) || object.safetyWarnings.length > 10 || object.safetyWarnings.some((entry) => !text(entry, 1000))) {
    throw new WorkerError("INVALID_RESULT");
  }
  const ids = new Set<string>();
  for (const entry of object.recommendations) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || Object.keys(entry).some((key) => !["taskId", "reason"].includes(key)) ||
      !text(entry.taskId, 200) || !text(entry.reason, 2000) || ids.has(entry.taskId)) throw new WorkerError("INVALID_RESULT");
    ids.add(entry.taskId);
  }
  return object as unknown as AgentResult;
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
  return job;
}
