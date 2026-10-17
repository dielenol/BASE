import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentEvents, agentRuns, tasks, type AgentEventCode, type AgentRunResult } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getTodayContext } from "@/modules/agent-tools/service";
import type { TodayContext } from "@/modules/agent-tools/types";
import { agentFailureCodeSchema, agentRunResultSchema, createAgentRunSchema } from "./schemas";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Run = typeof agentRuns.$inferSelect;
export const AGENT_LIMITS = { dailyRuns: 10, attempts: 2, attemptMs: 180_000, leaseMs: 30_000, ttlMs: 600_000, resultBytes: 65_536 } as const;
export type AgentRunDto = ReturnType<typeof dto>;
export type ClaimedAgentRun = { id: string; userId: string; generation: number; deadlineAt: string; context: TodayContext };
function dto(run: Run) {
  return { id: run.id, status: run.status, generation: run.generation, attempts: run.attempts, result: run.status === "succeeded" ? run.result : null, errorCode: run.errorCode, createdAt: run.createdAt.toISOString(), updatedAt: run.updatedAt.toISOString(), finishedAt: run.finishedAt?.toISOString() ?? null, expiresAt: run.expiresAt.toISOString(), context: run.context as TodayContext };
}
function conflict() { return new PublicHttpError(409, "AGENT_LEASE_LOST", "실행 소유권 또는 유효기간이 변경되었습니다."); }
async function locked<T>(work: (tx: Transaction) => Promise<T>) {
  return getDb().transaction(async (tx) => {
    // All queue transitions share one lock, so claim, cancellation and completion
    // have a single durable ordering even with multiple server instances.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('life-os-agent-runs-v1'))`);
    return work(tx);
  });
}
async function event(tx: Transaction, run: Run, code: AgentEventCode, now: Date) {
  const sequence = run.eventSequence + 1;
  await tx.insert(agentEvents).values({ runId: run.id, sequence, generation: run.generation, code, createdAt: now });
  await tx.update(agentRuns).set({ eventSequence: sequence }).where(eq(agentRuns.id, run.id));
}
async function owned(tx: Transaction, userId: string, id: string) {
  const [run] = await tx.select().from(agentRuns).where(and(eq(agentRuns.id, id), eq(agentRuns.userId, userId)));
  if (!run) throw new PublicHttpError(404, "AGENT_RUN_NOT_FOUND", "실행을 찾을 수 없습니다.");
  return run;
}
function validLease(run: Run, workerId: string, generation: number, now: Date) {
  return run.status === "running" && run.workerId === workerId && run.generation === generation && !run.cancelRequestedAt && !!run.leaseUntil && run.leaseUntil > now && !!run.deadlineAt && run.deadlineAt > now && run.expiresAt > now;
}
async function lease(tx: Transaction, workerId: string, id: string, generation: number, now: Date) {
  const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
  if (!run || !validLease(run, workerId, generation, now)) throw conflict();
  return run;
}
function claimDto(run: Run): ClaimedAgentRun {
  return { id: run.id, userId: run.userId, generation: run.generation, deadlineAt: run.deadlineAt!.toISOString(), context: run.context as TodayContext };
}
async function recover(tx: Transaction, now: Date) {
  const runs = await tx.select().from(agentRuns).where(inArray(agentRuns.status, ["queued", "running"]));
  for (const run of runs) {
    const expired = run.expiresAt <= now;
    const lost = run.status === "running" && (!run.leaseUntil || run.leaseUntil <= now || !run.deadlineAt || run.deadlineAt <= now);
    if (!expired && !lost) continue;
    const retry = !expired && run.attempts < AGENT_LIMITS.attempts;
    const [updated] = await tx.update(agentRuns).set({ status: retry ? "queued" : "interrupted", workerId: null, leaseUntil: null, deadlineAt: null, finishedAt: retry ? null : now, errorCode: retry ? null : "execution_expired", updatedAt: now }).where(eq(agentRuns.id, run.id)).returning();
    await event(tx, updated, retry ? "retrying" : "interrupted", now);
  }
}
export async function createAgentRun(userId: string, input: { requestId: string }, now = new Date()) {
  const { requestId } = createAgentRunSchema.parse(input);
  const [existing] = await getDb().select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.requestId, requestId)));
  if (existing) return dto(existing);
  const context = await getTodayContext(userId, now);
  if (!context.freshness.complete) throw new PublicHttpError(409, "AGENT_CONTEXT_INCOMPLETE", "최신 데이터를 확인한 뒤 다시 실행해 주세요.", { warnings: context.freshness.warnings });
  return locked(async (tx) => {
    const [replay] = await tx.select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.requestId, requestId)));
    if (replay) return dto(replay);
    // A rolling 24-hour limit is conservative across user timezone/DST changes.
    const recent = await tx.select({ id: agentRuns.id }).from(agentRuns).where(and(eq(agentRuns.userId, userId), gte(agentRuns.createdAt, new Date(now.getTime() - 86_400_000))));
    if (recent.length >= AGENT_LIMITS.dailyRuns) throw new PublicHttpError(429, "AGENT_DAILY_LIMIT", "하루 실행 한도에 도달했습니다.");
    const [run] = await tx.insert(agentRuns).values({ userId, requestId, context, expiresAt: new Date(now.getTime() + AGENT_LIMITS.ttlMs), createdAt: now, updatedAt: now }).returning();
    await event(tx, run, "queued", now);
    return dto(run);
  });
}
export async function listAgentRuns(userId: string, now = new Date()) {
  return locked(async (tx) => {
    await recover(tx, now);
    return (await tx.select().from(agentRuns).where(eq(agentRuns.userId, userId)).orderBy(desc(agentRuns.createdAt), desc(agentRuns.id)).limit(10)).map(dto);
  });
}
export async function getAgentRun(userId: string, id: string, now = new Date()) {
  return locked(async (tx) => {
    await recover(tx, now);
    return dto(await owned(tx, userId, id));
  });
}
export async function getAgentEvents(userId: string, id: string, after = 0) {
  return getDb().transaction(async (tx) => {
    await owned(tx, userId, id);
    return (await tx.select().from(agentEvents).where(and(eq(agentEvents.runId, id), gte(agentEvents.sequence, Math.max(0, Math.trunc(after)) + 1))).orderBy(asc(agentEvents.sequence)).limit(100)).map((item) => ({ sequence: item.sequence, generation: item.generation, code: item.code, createdAt: item.createdAt.toISOString() }));
  });
}
export async function cancelAgentRun(userId: string, id: string, now = new Date()) {
  return locked(async (tx) => {
    const run = await owned(tx, userId, id);
    if (run.status !== "queued" && run.status !== "running") return dto(run);
    const [updated] = await tx.update(agentRuns).set({ status: "cancelled", cancelRequestedAt: now, finishedAt: now, leaseUntil: null, updatedAt: now }).where(eq(agentRuns.id, id)).returning();
    await event(tx, updated, "cancelled", now);
    return dto(updated);
  });
}
export async function claimAgentRun(workerId: string, userId: string, now = new Date()): Promise<ClaimedAgentRun | null> {
  return locked(async (tx) => {
    await recover(tx, now);
    if ((await tx.select({ id: agentRuns.id }).from(agentRuns).where(eq(agentRuns.status, "running")).limit(1)).length) return null;
    const [run] = await tx.select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.status, "queued"), lt(agentRuns.attempts, AGENT_LIMITS.attempts))).orderBy(asc(agentRuns.createdAt), asc(agentRuns.id)).limit(1);
    if (!run) return null;
    const [updated] = await tx.update(agentRuns).set({ status: "running", generation: run.generation + 1, attempts: run.attempts + 1, toolCalls: 0, workerId, leaseUntil: new Date(Math.min(now.getTime() + AGENT_LIMITS.leaseMs, run.expiresAt.getTime())), deadlineAt: new Date(Math.min(now.getTime() + AGENT_LIMITS.attemptMs, run.expiresAt.getTime())), updatedAt: now }).where(eq(agentRuns.id, run.id)).returning();
    await event(tx, updated, "claimed", now);
    return claimDto(updated);
  });
}
export async function assertAgentRunLease(workerId: string, id: string, generation: number, now = new Date()) { return locked(async (tx) => claimDto(await lease(tx, workerId, id, generation, now))); }
export async function heartbeatAgentRun(workerId: string, id: string, generation: number, now = new Date()) {
  return locked(async (tx) => {
    const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
    if (!run || !validLease(run, workerId, generation, now)) return false;
    await tx.update(agentRuns).set({ leaseUntil: new Date(Math.min(now.getTime() + AGENT_LIMITS.leaseMs, run.deadlineAt!.getTime(), run.expiresAt.getTime())), updatedAt: now }).where(eq(agentRuns.id, id));
    return true;
  });
}
export async function completeAgentRun(workerId: string, id: string, generation: number, input: unknown, now = new Date()) {
  // Validate size before parsing to bound persisted/returned output independently of SDK behavior.
  let encoded: string;
  try { encoded = JSON.stringify(input); } catch { throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "결과 형식이 올바르지 않습니다."); }
  if (!encoded || Buffer.byteLength(encoded, "utf8") > AGENT_LIMITS.resultBytes) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "결과 크기를 초과했습니다.");
  const parsed = agentRunResultSchema.safeParse(input);
  if (!parsed.success) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "결과 형식이 올바르지 않습니다.");
  const result: AgentRunResult = parsed.data;
  return locked(async (tx) => {
    const [previous] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
    if (previous?.status === "succeeded" && previous.workerId === workerId && previous.generation === generation && JSON.stringify(agentRunResultSchema.parse(previous.result)) === JSON.stringify(result)) return dto(previous);
    const run = await lease(tx, workerId, id, generation, now);
    const context = run.context as TodayContext;
    if (!context.freshness.complete || result.recommendations.some((item) => !context.tasks.some((task) => task.id === item.taskId))) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "조회한 작업만 추천할 수 있습니다.");
    if (result.recommendations.length) {
      const current = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.userId, run.userId), inArray(tasks.id, result.recommendations.map((item) => item.taskId))));
      if (current.length !== result.recommendations.length) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "소유한 작업만 추천할 수 있습니다.");
    }
    const [updated] = await tx.update(agentRuns).set({ status: "succeeded", result, finishedAt: now, leaseUntil: null, updatedAt: now }).where(eq(agentRuns.id, id)).returning();
    await event(tx, updated, "succeeded", now);
    return dto(updated);
  });
}
export async function failAgentRun(workerId: string, id: string, generation: number, input: unknown, now = new Date()) {
  const errorCode = agentFailureCodeSchema.parse(input);
  return locked(async (tx) => {
    const run = await lease(tx, workerId, id, generation, now);
    const retry = errorCode !== "invalid_result" && run.attempts < AGENT_LIMITS.attempts;
    const [updated] = await tx.update(agentRuns).set({ status: retry ? "queued" : "failed", errorCode, workerId: null, leaseUntil: null, deadlineAt: null, finishedAt: retry ? null : now, updatedAt: now }).where(eq(agentRuns.id, id)).returning();
    await event(tx, updated, retry ? "retrying" : "failed", now);
    return dto(updated);
  });
}
