import "server-only";

import { createHmac, randomUUID } from "node:crypto";
import { PublicHttpError } from "@/lib/errors";

export const AGENT_IDLE_POLL_MS = 60 * 60_000;

export function getAgentWorkerWakeConfig(env: NodeJS.ProcessEnv = process.env) {
  if (!env.LIFE_OS_AGENT_WORKER_URL || !env.LIFE_OS_AGENT_WORKER_SECRET
    || env.LIFE_OS_AGENT_WORKER_SECRET.length < 32) return null;
  try {
    const url = new URL(env.LIFE_OS_AGENT_WORKER_URL);
    const local = env.NODE_ENV !== "production" && url.protocol === "http:"
      && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const workerId = env.LIFE_OS_AGENT_WORKER_ID || "base-agent-1";
    if ((url.protocol !== "https:" && !local) || url.username || url.password
      || url.pathname !== "/" || url.search || url.hash
      || !/^[a-zA-Z0-9_-]{1,80}$/.test(workerId)) return null;
    return { url: new URL("/internal/wake", url), secret: env.LIFE_OS_AGENT_WORKER_SECRET, workerId };
  } catch { return null; }
}

export function requireAgentWorkerWakeConfig() {
  const config = getAgentWorkerWakeConfig();
  if (!config) throw new PublicHttpError(503, "AGENT_WAKE_NOT_CONFIGURED", "실행 알림 연결이 준비되지 않았습니다.");
  return config;
}

export async function scheduleAgentWorkerWake(delivery?: { runId: string; requestId: string }) {
  const config = requireAgentWorkerWakeConfig();
  const body = JSON.stringify({ action: "wake", workerId: config.workerId });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const timestamp = String(Date.now());
    const requestId = randomUUID();
    try {
      const response = await fetch(config.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-agent-timestamp": timestamp,
          "x-agent-request-id": requestId,
          "x-agent-signature": createHmac("sha256", config.secret)
            .update(`${timestamp}\n${requestId}\n${body}`).digest("hex"),
        },
        body,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(1_500),
      });
      if (response.status === 202) {
        const acknowledgement: unknown = await response.json();
        if (acknowledgement && typeof acknowledgement === "object" && "wakeProtocol" in acknowledgement && acknowledgement.wakeProtocol === 2 &&
          "durable" in acknowledgement && acknowledgement.durable === true) return;
      } else await response.body?.cancel();
      if (response.status >= 400 && response.status < 500 && response.status !== 429) break;
    } catch {
      // A lost acknowledgement can follow a durable delivery; never cancel the committed run.
    }
  }
  throw new PublicHttpError(503, "AGENT_WAKE_DELIVERY_UNCONFIRMED", "실행 요청의 전달 확인을 받지 못했습니다. 같은 요청으로 다시 시도해주세요.", { ...delivery, delivery: "unconfirmed" });
}
