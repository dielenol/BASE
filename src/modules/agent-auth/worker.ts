import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { lt } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { agentWorkerNonces } from "@/db/schema";
import { getServerEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";

export function verifyAgentWorkerCredentials(request: Request, rawBody: string, now = new Date()) {
  const env = getServerEnv();
  if (!env.LIFE_OS_AGENT_WORKER_SECRET || !env.LIFE_OS_AGENT_OWNER_ID) throw new PublicHttpError(503, "AGENT_WORKER_NOT_CONFIGURED", "실행 연결이 준비되지 않았습니다.");
  const timestamp = request.headers.get("x-agent-timestamp") ?? "";
  const requestId = request.headers.get("x-agent-request-id") ?? "";
  const supplied = request.headers.get("x-agent-signature") ?? "";
  const invalid = () => new PublicHttpError(401, "AGENT_INVALID_WORKER", "실행기 인증을 확인해주세요.");
  if (!/^\d{13}$/.test(timestamp) || Math.abs(now.getTime() - Number(timestamp)) > 60_000 || !z.uuid().safeParse(requestId).success || !/^[a-f0-9]{64}$/.test(supplied)) throw invalid();
  const expected = createHmac("sha256", env.LIFE_OS_AGENT_WORKER_SECRET).update(`${timestamp}\n${requestId}\n${rawBody}`).digest();
  if (!timingSafeEqual(Buffer.from(supplied, "hex"), expected)) throw invalid();
  return { workerId: env.LIFE_OS_AGENT_WORKER_ID, userId: env.LIFE_OS_AGENT_OWNER_ID };
}

export async function authenticateAgentWorker(request: Request, rawBody: string, now = new Date()) {
  const principal = verifyAgentWorkerCredentials(request, rawBody, now);
  const requestId = request.headers.get("x-agent-request-id")!;
  const [nonce] = await getDb().insert(agentWorkerNonces).values({ requestId, expiresAt: new Date(now.getTime() + 120_000) }).onConflictDoNothing().returning({ requestId: agentWorkerNonces.requestId });
  if (!nonce) throw new PublicHttpError(409, "AGENT_WORKER_REPLAY", "이미 처리한 실행기 요청입니다.");
  await getDb().delete(agentWorkerNonces).where(lt(agentWorkerNonces.expiresAt, now));
  return principal;
}
