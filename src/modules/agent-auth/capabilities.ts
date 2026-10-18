import "server-only";
import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";

export function agentExecutionEnabled(userId: string) {
  const env = getServerEnv();
  return Boolean(env.LIFE_OS_AGENT_WORKER_SECRET && env.LIFE_OS_AGENT_OWNER_ID === userId && env.AUTH_SECRET);
}
export function agentChatEnabled(userId: string) {
  return agentExecutionEnabled(userId) && getServerEnv().LIFE_OS_AGENT_CHAT_ENABLED === "true";
}
export function assertAgentChatEnabled(userId: string) {
  if (!agentChatEnabled(userId)) throw new PublicHttpError(503, "AGENT_CHAT_UNAVAILABLE", "대화 실행 연결을 준비 중입니다.");
}
