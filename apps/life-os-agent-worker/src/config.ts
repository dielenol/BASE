export interface WorkerConfig {
  baseUrl: string;
  secret: string;
  workerId: string;
  apiKey: string;
  model?: string;
  port: number;
}

export function readConfig(env: NodeJS.ProcessEnv): WorkerConfig {
  const url = new URL(env.LIFE_OS_AGENT_BASE_URL ?? "");
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) ||
    url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("INVALID_AGENT_BASE_URL");
  const secret = env.LIFE_OS_AGENT_WORKER_SECRET ?? "";
  if (secret.length < 32) throw new Error("INVALID_AGENT_WORKER_SECRET");
  const apiKey = env.CODEX_API_KEY || env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("MODEL_AUTH_REQUIRED");
  const workerId = env.LIFE_OS_AGENT_WORKER_ID || "base-agent-1";
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(workerId)) throw new Error("INVALID_AGENT_WORKER_ID");
  const port = Number(env.LIFE_OS_AGENT_WORKER_PORT || "3003");
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) throw new Error("INVALID_AGENT_WORKER_PORT");
  return { baseUrl: url.origin, secret, workerId, apiKey, port, ...(env.LIFE_OS_AGENT_MODEL ? { model: env.LIFE_OS_AGENT_MODEL } : {}) };
}
