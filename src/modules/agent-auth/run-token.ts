import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { agentRuns } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { assertAgentRunLease, type ClaimedAgentRun } from "@/modules/agent-runs/repository";

const claimsSchema = z.object({ aud: z.literal("base-agent-tools-v1"), runId: z.uuid(), userId: z.uuid(), workerId: z.string().min(1).max(100), generation: z.number().int().positive(), exp: z.number().int().positive() }).strict();
export type RunClaims = z.infer<typeof claimsSchema>;
const invalid = () => new PublicHttpError(401, "AGENT_INVALID_RUN_TOKEN", "실행 권한이 만료되었거나 변경되었습니다.");
function signature(body: string) { return createHmac("sha256", requireEnv("AUTH_SECRET")).update(`base-agent-tools-v1:${body}`).digest(); }
export function signAgentRunToken(run: ClaimedAgentRun, workerId: string) {
  const body = Buffer.from(JSON.stringify(claimsSchema.parse({ aud: "base-agent-tools-v1", runId: run.id, userId: run.userId, workerId, generation: run.generation, exp: Date.parse(run.deadlineAt) }))).toString("base64url");
  return `base_run_${body}.${signature(body).toString("base64url")}`;
}
export async function authenticateAgentRunToken(token: string, now = new Date()) {
  const parts = token.replace(/^base_run_/, "").split(".");
  if (!token.startsWith("base_run_") || parts.length !== 2 || !/^[A-Za-z0-9_-]{1,1024}$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) throw invalid();
  const actual = Buffer.from(parts[1], "base64url");
  const expected = signature(parts[0]);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw invalid();
  let claims: RunClaims;
  try { claims = claimsSchema.parse(JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"))); } catch { throw invalid(); }
  if (claims.exp <= now.getTime()) throw invalid();
  const run = await assertAgentRunLease(claims.workerId, claims.runId, claims.generation, now);
  if (run.userId !== claims.userId) throw invalid();
  return { claims, run };
}
export async function consumeAgentToolCall(claims: RunClaims, now = new Date()) {
  const [run] = await getDb().update(agentRuns).set({ toolCalls: sql`${agentRuns.toolCalls} + 1` }).where(and(
    eq(agentRuns.id, claims.runId), eq(agentRuns.userId, claims.userId), eq(agentRuns.workerId, claims.workerId),
    eq(agentRuns.generation, claims.generation), eq(agentRuns.status, "running"), isNull(agentRuns.cancelRequestedAt),
    gt(agentRuns.leaseUntil, now), gt(agentRuns.deadlineAt, now), gt(agentRuns.expiresAt, now), lt(agentRuns.toolCalls, 20),
  )).returning({ id: agentRuns.id });
  if (!run) throw new PublicHttpError(403, "AGENT_TOOL_LIMIT_OR_LEASE", "도구 실행 한도 또는 실행 권한을 확인해주세요.");
}
