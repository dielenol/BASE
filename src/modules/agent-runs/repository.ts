import { createHash } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentActions, agentConversations, agentEvents, agentRunSources, agentRuns, tasks, thinkingProposals, users, type AgentEventCode, type AgentProgress, type AgentRunResult, type AgentRuntimeBinding, type AgentSource, type AgentUsage, type ThinkingContext, type ThinkingContextSelection } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getTodayContext } from "@/modules/agent-tools/service";
import type { TodayContext } from "@/modules/agent-tools/types";
import { agentChatEnabled, assertAgentChatEnabled } from "@/modules/agent-auth/capabilities";
import { getDateKey } from "@/modules/tasks/domain";
import { encodeAgentCursor } from "@/modules/agent-conversations/cursor";
import { snapshotThinkingContext } from "@/modules/thinking/context";
import { saveThinkingProposal } from "@/modules/thinking/proposals";
import { thinkingProposalPayloadSchema } from "@/modules/thinking/schemas";
import { agentCompletionResultSchema, agentFailureCodeSchema, agentProgressSchema, agentRuntimeBindingSchema, agentRunResultSchema, createAgentRunSchema, createAgentChatTurnSchema } from "./schemas";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type ReadDatabase = Pick<Transaction, "select">;
type Run = typeof agentRuns.$inferSelect;
export const AGENT_LIMITS = { attempts: 2, attemptMs: 180_000, leaseMs: 30_000, ttlMs: 600_000, resultBytes: 65_536 } as const;
export type AgentRunDto = ReturnType<typeof dto>;
export type ClaimedAgentRun = { id: string; userId: string; generation: number; deadlineAt: string; context: TodayContext | ThinkingContext; kind: Run["kind"]; conversationId: string | null; prompt: string | null; runtimeHostId: string | null; runtimeThreadId: string | null; lastCommittedTurnId: string | null; runtimeUsageBaseline: AgentUsage | null };
type ActionRow = typeof agentActions.$inferSelect;
export function isThinkingAgentContext(context: unknown): context is ThinkingContext {
  return Boolean(context && typeof context === "object" && "scope" in context && context.scope === "thinking");
}
function visibleContext(run: Run): TodayContext {
  const context = run.context as TodayContext;
  if (!isThinkingAgentContext(run.context)) return context;
  // The saved source snapshot is available through the proposal; don't resend
  // its body in every progress event or include internal request fingerprints.
  const { asOf, timeZone, date, fingerprint, freshness, tasks, goals, events } = context;
  return { asOf, timeZone, date, fingerprint, freshness, tasks, goals, events };
}
function dto(run: Run, sources: AgentSource[] = [], actions: ActionRow[] = []) {
  return { id: run.id, kind: run.kind, conversationId: run.conversationId, prompt: run.prompt, status: run.status, generation: run.generation, attempts: run.attempts, result: run.status === "succeeded" ? run.result : null, errorCode: run.errorCode, createdAt: run.createdAt.toISOString(), updatedAt: run.updatedAt.toISOString(), startedAt: run.startedAt?.toISOString() ?? null, finishedAt: run.finishedAt?.toISOString() ?? null, expiresAt: run.expiresAt.toISOString(), context: visibleContext(run), progress: run.progress, sources, actions: actions.map((action) => ({ id: action.id, kind: action.kind, payload: action.payload, payloadHash: action.payloadHash, status: action.status, applicationResult: action.applicationResult, createdAt: action.createdAt.toISOString(), appliedAt: action.appliedAt?.toISOString() ?? null })) };
}
async function hydrated(tx: ReadDatabase, run: Run): Promise<AgentRunDto> {
  if (run.status !== "succeeded") return dto(run);
  const sourceIds = run.result?.sourceIds ?? [];
  const actionIds = run.result?.actionIds ?? [];
  const sources = sourceIds.length ? await tx.select().from(agentRunSources).where(and(eq(agentRunSources.runId, run.id), eq(agentRunSources.generation, run.generation), inArray(agentRunSources.sourceId, sourceIds))) : [];
  const actions = actionIds.length ? await tx.select().from(agentActions).where(and(eq(agentActions.userId, run.userId), eq(agentActions.runId, run.id), eq(agentActions.generation, run.generation), inArray(agentActions.id, actionIds))) : [];
  return dto(run, sources.sort((a, b) => sourceIds.indexOf(a.sourceId) - sourceIds.indexOf(b.sourceId)).map((row) => row.source), actions.sort((a, b) => actionIds.indexOf(a.id) - actionIds.indexOf(b.id)));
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
async function owned(tx: ReadDatabase, userId: string, id: string) {
  const [run] = await tx.select().from(agentRuns).where(and(eq(agentRuns.id, id), eq(agentRuns.userId, userId)));
  if (!run) throw new PublicHttpError(404, "AGENT_RUN_NOT_FOUND", "실행을 찾을 수 없습니다.");
  return run;
}
function validLease(run: Run, workerId: string, generation: number, now: Date) {
  return (run.kind !== "chat_turn" || agentChatEnabled(run.userId)) && run.status === "running" && run.workerId === workerId && run.generation === generation && !run.cancelRequestedAt && !!run.leaseUntil && run.leaseUntil > now && !!run.deadlineAt && run.deadlineAt > now && run.expiresAt > now;
}
async function lease(tx: Transaction, workerId: string, id: string, generation: number, now: Date) {
  const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
  if (!run || !validLease(run, workerId, generation, now)) throw conflict();
  return run;
}
async function claimDto(tx: Transaction, run: Run): Promise<ClaimedAgentRun> {
  const [conversation] = run.conversationId ? await tx.select().from(agentConversations).where(and(eq(agentConversations.id, run.conversationId), eq(agentConversations.userId, run.userId))) : [];
  if (isThinkingAgentContext(run.context)) {
    if (run.kind !== "chat_turn" || conversation?.thinkingProjectId !== run.context.projectId) throw new PublicHttpError(409, "AGENT_RUNTIME_HOST_MISMATCH", "이 실행의 생각 공간을 확인할 수 없습니다.");
    const { scope, projectId, projectName, sources } = run.context;
    return { id: run.id, userId: run.userId, generation: run.generation, deadlineAt: (run.deadlineAt ?? run.expiresAt).toISOString(), context: { scope, projectId, projectName, sources }, kind: run.kind, conversationId: run.conversationId, prompt: run.prompt, runtimeHostId: null, runtimeThreadId: null, lastCommittedTurnId: null, runtimeUsageBaseline: null };
  }
  if (run.kind === "chat_turn" && (!conversation || conversation.thinkingProjectId || (conversation.runtimeHostId && conversation.runtimeHostId !== run.workerId))) throw new PublicHttpError(409, "AGENT_RUNTIME_HOST_MISMATCH", "이 대화의 실행기와 영구 저장소 연결을 확인해주세요.");
  return { id: run.id, userId: run.userId, generation: run.generation, deadlineAt: (run.deadlineAt ?? run.expiresAt).toISOString(), context: run.context as TodayContext, kind: run.kind, conversationId: run.conversationId, prompt: run.prompt, runtimeHostId: conversation?.runtimeHostId ?? null, runtimeThreadId: conversation?.runtimeThreadId ?? null, lastCommittedTurnId: conversation?.lastCommittedTurnId ?? null, runtimeUsageBaseline: conversation?.runtimeUsageTotal ?? null };
}
function needsRecovery(run: Run, now: Date) {
  return (run.status === "queued" || run.status === "running") &&
    (run.expiresAt <= now || (run.status === "running" && (!run.leaseUntil || run.leaseUntil <= now || !run.deadlineAt || run.deadlineAt <= now)));
}
async function recover(tx: Transaction, now: Date) {
  const runs = await tx.select().from(agentRuns).where(inArray(agentRuns.status, ["queued", "running"]));
  for (const run of runs) {
    const expired = run.expiresAt <= now;
    if (!needsRecovery(run, now)) continue;
    const retry = !expired && run.attempts < AGENT_LIMITS.attempts;
    const [updated] = await tx.update(agentRuns).set({ status: retry ? "queued" : "interrupted", workerId: null, leaseUntil: null, deadlineAt: null, finishedAt: retry ? null : now, errorCode: retry ? null : "execution_expired", updatedAt: now }).where(eq(agentRuns.id, run.id)).returning();
    await event(tx, updated, retry ? "retrying" : "interrupted", now);
  }
}
export type AgentChatTurnInput = { requestId: string; prompt: string; thinkingSelection?: ThinkingContextSelection[] };
type NewRunInput = { requestId: string; kind: "today_digest"; conversationId: null; prompt: null } | (AgentChatTurnInput & { kind: "chat_turn"; conversationId: string });
const selectionHash = (input: NewRunInput) => input.kind === "chat_turn" && input.thinkingSelection
  ? createHash("sha256").update(JSON.stringify(input.thinkingSelection)).digest("hex")
  : undefined;
function assertReplay(run: Run, input: NewRunInput) {
  if (run.kind !== input.kind || run.conversationId !== input.conversationId || run.prompt !== input.prompt ||
    run.context.requestHash !== selectionHash(input)) throw new PublicHttpError(409, "AGENT_REQUEST_REUSED", "다른 대화나 입력에 같은 요청 번호를 사용할 수 없습니다.");
}
export async function createAgentRun(userId: string, input: { requestId: string }, now = new Date()) {
  return createRun(userId, { ...createAgentRunSchema.parse(input), kind: "today_digest", conversationId: null, prompt: null }, now);
}
export async function createAgentChatTurn(userId: string, conversationId: string, input: AgentChatTurnInput, now = new Date()) {
  assertAgentChatEnabled(userId);
  return createRun(userId, { ...createAgentChatTurnSchema.parse(input), kind: "chat_turn", conversationId }, now);
}
export async function deleteAgentConversationWithRuns(userId: string, id: string, thinkingProjectId?: string) {
  return locked(async (tx) => {
    const [conversation] = await tx.select({ id: agentConversations.id }).from(agentConversations).where(and(eq(agentConversations.id, id), eq(agentConversations.userId, userId),
      thinkingProjectId ? eq(agentConversations.thinkingProjectId, thinkingProjectId) : isNull(agentConversations.thinkingProjectId))).for("update");
    if (!conversation) throw new PublicHttpError(404, "AGENT_CONVERSATION_NOT_FOUND", "대화를 찾을 수 없습니다.");
    assertAgentChatEnabled(userId);
    const [busy] = await tx.select({ id: agentRuns.id }).from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.conversationId, id), inArray(agentRuns.status, ["queued", "running"]))).limit(1);
    if (busy) throw new PublicHttpError(409, "AGENT_CONVERSATION_BUSY", "답변을 취소하거나 완료된 후 대화를 삭제해주세요.");
    // The queue lock also fences new turns and worker transitions. Existing
    // foreign keys remove runs, events, sources and action drafts atomically.
    await tx.delete(agentConversations).where(and(eq(agentConversations.id, id), eq(agentConversations.userId, userId)));
    return { deleted: true as const, id };
  });
}
async function createRun(userId: string, input: NewRunInput, now: Date) {
  const [existing] = await getDb().select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.requestId, input.requestId)));
  if (existing) return getDb().transaction((tx) => { assertReplay(existing, input); return hydrated(tx, existing); });
  let context: TodayContext;
  if (input.kind === "today_digest") {
    context = await getTodayContext(userId, now);
    if (!context.freshness.complete) throw new PublicHttpError(409, "AGENT_CONTEXT_INCOMPLETE", "최신 데이터를 확인한 뒤 다시 실행해 주세요.", { warnings: context.freshness.warnings });
  } else {
    const [user] = await getDb().select({ timeZone: users.timeZone }).from(users).where(eq(users.id, userId));
    if (!user) throw new PublicHttpError(404, "USER_NOT_FOUND", "사용자를 찾을 수 없습니다.");
    context = { asOf: now.toISOString(), timeZone: user.timeZone, date: getDateKey(now, user.timeZone), fingerprint: "global-chat", freshness: { complete: true, warnings: [] }, tasks: [], goals: [], events: [] };
  }
  return locked(async (tx) => {
    await recover(tx, now);
    const [replay] = await tx.select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.requestId, input.requestId)));
    if (replay) { assertReplay(replay, input); return hydrated(tx, replay); }
    let thinkingContext: ThinkingContext | undefined;
    if (input.kind === "chat_turn") {
      const [conversation] = await tx.select().from(agentConversations).where(and(eq(agentConversations.id, input.conversationId), eq(agentConversations.userId, userId))).for("update");
      if (!conversation) throw new PublicHttpError(404, "AGENT_CONVERSATION_NOT_FOUND", "대화를 찾을 수 없습니다.");
      if (Boolean(conversation.thinkingProjectId) !== Boolean(input.thinkingSelection)) {
        throw new PublicHttpError(400, "AGENT_THINKING_SCOPE_MISMATCH", "대화에 맞는 생각 원문 범위를 선택해주세요.");
      }
      const [busy] = await tx.select({ id: agentRuns.id }).from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.conversationId, input.conversationId), inArray(agentRuns.status, ["queued", "running"]))).limit(1);
      if (busy) throw new PublicHttpError(409, "AGENT_CONVERSATION_BUSY", "현재 답변이 끝난 뒤 다음 메시지를 보내주세요.");
      if (conversation.thinkingProjectId && input.thinkingSelection) {
        thinkingContext = await snapshotThinkingContext(tx, userId, conversation.thinkingProjectId, input.thinkingSelection);
      }
      await tx.update(agentConversations).set({ updatedAt: now, ...(conversation.title === "새 대화" ? { title: input.prompt.slice(0, 50) } : {}) }).where(eq(agentConversations.id, conversation.id));
    }
    const [run] = await tx.insert(agentRuns).values({
      userId, requestId: input.requestId, kind: input.kind, conversationId: input.conversationId, prompt: input.prompt,
      runtime: input.kind === "chat_turn" ? "app-server" : "sdk", runtimeVersion: "2",
      context: thinkingContext ? { ...context, ...thinkingContext, requestHash: selectionHash(input) } : context,
      expiresAt: new Date(now.getTime() + AGENT_LIMITS.ttlMs), createdAt: now, updatedAt: now,
    }).returning();
    await event(tx, run, "queued", now);
    return dto(run);
  });
}
export async function listAgentRuns(userId: string, now = new Date()) {
  return locked(async (tx) => {
    await recover(tx, now);
    return Promise.all((await tx.select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.kind, "today_digest"))).orderBy(desc(agentRuns.createdAt), desc(agentRuns.id)).limit(10)).map((run) => hydrated(tx, run)));
  });
}
export async function getAgentRun(userId: string, id: string, now = new Date()) {
  const db = getDb();
  const run = await owned(db, userId, id);
  // Most status polls only read a live or terminal run. Keep ownership in SQL
  // on every read; only recovery needs the global queue transition lock.
  if (!needsRecovery(run, now)) return hydrated(db, run);
  return locked(async (tx) => {
    await recover(tx, now);
    return hydrated(tx, await owned(tx, userId, id));
  });
}
export type AgentRunCursor = { createdAt: Date; id: string };
export async function listAgentConversationRuns(userId: string, conversationId: string, now = new Date(), before?: AgentRunCursor) {
  return (await listAgentConversationRunsPage(userId, conversationId, now, before)).runs;
}
export async function listAgentConversationRunsPage(userId: string, conversationId: string, now = new Date(), before?: AgentRunCursor) {
  return locked(async (tx) => {
    const [conversation] = await tx.select({ id: agentConversations.id }).from(agentConversations).where(and(eq(agentConversations.userId, userId), eq(agentConversations.id, conversationId)));
    if (!conversation) throw new PublicHttpError(404, "AGENT_CONVERSATION_NOT_FOUND", "대화를 찾을 수 없습니다.");
    await recover(tx, now);
    const rows = await tx.select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.conversationId, conversationId), eq(agentRuns.kind, "chat_turn"), before ? or(lt(agentRuns.createdAt, before.createdAt), and(eq(agentRuns.createdAt, before.createdAt), lt(agentRuns.id, before.id))) : undefined)).orderBy(desc(agentRuns.createdAt), desc(agentRuns.id)).limit(41);
    const page = rows.slice(0, 40).reverse();
    return { runs: await Promise.all(page.map((run) => hydrated(tx, run))), olderCursor: rows.length > 40 ? encodeAgentCursor(page[0].createdAt, page[0].id) : null };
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
    if (run.kind === "chat_turn") assertAgentChatEnabled(userId);
    if (run.status !== "queued" && run.status !== "running") return hydrated(tx, run);
    const [updated] = await tx.update(agentRuns).set({ status: "cancelled", cancelRequestedAt: now, finishedAt: now, leaseUntil: null, updatedAt: now }).where(eq(agentRuns.id, id)).returning();
    await event(tx, updated, "cancelled", now);
    return dto(updated);
  });
}
export async function claimAgentRun(workerId: string, userId: string, now = new Date()): Promise<ClaimedAgentRun | null> {
  return locked(async (tx) => {
    await recover(tx, now);
    if ((await tx.select({ id: agentRuns.id }).from(agentRuns).where(eq(agentRuns.status, "running")).limit(1)).length) return null;
    for (;;) {
      const [run] = await tx.select().from(agentRuns).where(and(eq(agentRuns.userId, userId), eq(agentRuns.status, "queued"), or(eq(agentRuns.kind, "today_digest"), agentChatEnabled(userId) ? eq(agentRuns.kind, "chat_turn") : undefined), lt(agentRuns.attempts, AGENT_LIMITS.attempts))).orderBy(asc(agentRuns.createdAt), asc(agentRuns.id)).limit(1);
      if (!run) return null;
      try {
        await claimDto(tx, { ...run, workerId });
      } catch (error) {
        if (!(error instanceof PublicHttpError) || error.code !== "AGENT_RUNTIME_HOST_MISMATCH") throw error;
        // A changed runtime host cannot resume this conversation. End only that
        // turn so unrelated queued work can proceed without weakening the fence.
        const [failed] = await tx.update(agentRuns).set({ status: "failed", errorCode: "runtime_host_mismatch", workerId: null, leaseUntil: null, deadlineAt: null, finishedAt: now, updatedAt: now }).where(eq(agentRuns.id, run.id)).returning();
        await event(tx, failed, "failed", now);
        continue;
      }
      const [updated] = await tx.update(agentRuns).set({ status: "running", generation: run.generation + 1, attempts: run.attempts + 1, toolCalls: 0, progress: null, startedAt: now, workerId, leaseUntil: new Date(Math.min(now.getTime() + AGENT_LIMITS.leaseMs, run.expiresAt.getTime())), deadlineAt: new Date(Math.min(now.getTime() + AGENT_LIMITS.attemptMs, run.expiresAt.getTime())), updatedAt: now }).where(eq(agentRuns.id, run.id)).returning();
      await event(tx, updated, "claimed", now);
      return claimDto(tx, updated);
    }
  });
}
export async function isAgentQueueIdle(): Promise<boolean> {
  // Claims are globally serialized. A running lease, even for another owner,
  // needs the short recovery cadence rather than an idle sleep.
  const active = await getDb().select({ id: agentRuns.id }).from(agentRuns)
    .where(inArray(agentRuns.status, ["queued", "running"])).limit(1);
  return active.length === 0;
}
export async function assertAgentRunLease(workerId: string, id: string, generation: number, now = new Date()) { return locked(async (tx) => claimDto(tx, await lease(tx, workerId, id, generation, now))); }
export async function heartbeatAgentRun(workerId: string, id: string, generation: number, now = new Date()) {
  return locked(async (tx) => {
    const [run] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
    if (!run || !validLease(run, workerId, generation, now)) return false;
    await tx.update(agentRuns).set({ leaseUntil: new Date(Math.min(now.getTime() + AGENT_LIMITS.leaseMs, run.deadlineAt!.getTime(), run.expiresAt.getTime())), updatedAt: now }).where(eq(agentRuns.id, id));
    return true;
  });
}
function progressFor(run: Run, input?: unknown): AgentProgress | null {
  if (input === undefined) return run.progress;
  const progress = agentProgressSchema.parse(input);
  return !run.progress || progress.revision > run.progress.revision ? progress : run.progress;
}
export async function updateAgentProgress(workerId: string, id: string, generation: number, input: unknown, now = new Date()) {
  const progress = agentProgressSchema.parse(input);
  return locked(async (tx) => {
    const run = await lease(tx, workerId, id, generation, now);
    if (run.progress && progress.revision <= run.progress.revision) return { accepted: false };
    await tx.update(agentRuns).set({ progress, updatedAt: now }).where(eq(agentRuns.id, id));
    return { accepted: true };
  });
}
export async function completeAgentRun(workerId: string, id: string, generation: number, input: unknown, now = new Date(), runtimeBinding?: AgentRuntimeBinding, progressInput?: unknown) {
  const binding = runtimeBinding === undefined ? null : agentRuntimeBindingSchema.parse(runtimeBinding);
  // Validate size before parsing to bound persisted/returned output independently of SDK behavior.
  let encoded: string;
  try { encoded = JSON.stringify(input); } catch { throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "결과 형식이 올바르지 않습니다."); }
  if (!encoded || Buffer.byteLength(encoded, "utf8") > AGENT_LIMITS.resultBytes) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "결과 크기를 초과했습니다.");
  const parsed = agentCompletionResultSchema.safeParse(input);
  if (!parsed.success) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "결과 형식이 올바르지 않습니다.");
  const { thinkingProposal, ...baseResult } = parsed.data;
  return locked(async (tx) => {
    const [previous] = await tx.select().from(agentRuns).where(eq(agentRuns.id, id));
    if (previous?.status === "succeeded" && previous.workerId === workerId && previous.generation === generation &&
      JSON.stringify(previous.runtimeBinding ? agentRuntimeBindingSchema.parse(previous.runtimeBinding) : null) === JSON.stringify(binding)) {
      const { thinkingProposalId, ...previousBase } = agentRunResultSchema.parse(previous.result);
      if (JSON.stringify(previousBase) === JSON.stringify(baseResult)) {
        if (!thinkingProposal && !thinkingProposalId) return hydrated(tx, previous);
        if (thinkingProposal && thinkingProposalId) {
          const [proposal] = await tx.select({ payload: thinkingProposals.payload }).from(thinkingProposals)
            .where(and(eq(thinkingProposals.id, thinkingProposalId), eq(thinkingProposals.userId, previous.userId), eq(thinkingProposals.runId, previous.id)));
          if (proposal && JSON.stringify(thinkingProposalPayloadSchema.parse(proposal.payload)) === JSON.stringify(thinkingProposal)) return hydrated(tx, previous);
        }
      }
    }
    const run = await lease(tx, workerId, id, generation, now);
    if ((run.kind === "chat_turn") !== (binding !== null)) throw new PublicHttpError(400, "AGENT_INVALID_RUNTIME_BINDING", "대화 실행의 완료 정보를 확인해주세요.");
    const scoped = isThinkingAgentContext(run.context);
    if (scoped !== Boolean(thinkingProposal) || (scoped && (baseResult.recommendations.length || baseResult.sourceIds?.length || baseResult.actionIds?.length))) {
      throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "실행 범위에 맞는 제안만 저장할 수 있습니다.");
    }
    if (run.kind === "chat_turn") {
      await claimDto(tx, run);
      await tx.update(agentConversations).set(scoped ? { updatedAt: now } : {
        runtimeHostId: workerId, runtimeThreadId: binding!.threadId, lastCommittedTurnId: binding!.turnId, runtimeUsageTotal: binding!.usageTotal ?? null, updatedAt: now,
      }).where(and(eq(agentConversations.id, run.conversationId!), eq(agentConversations.userId, run.userId)));
    }
    const result: AgentRunResult = baseResult;
    if (thinkingProposal && isThinkingAgentContext(run.context)) {
      const { scope, projectId, projectName, sources } = run.context;
      const proposal = await saveThinkingProposal(tx, { userId: run.userId, projectId, runId: run.id,
        context: { scope, projectId, projectName, sources }, payload: thinkingProposal, now });
      result.thinkingProposalId = proposal.id;
    } else {
      const context = run.context as TodayContext;
      const evidence = await tx.select().from(agentRunSources).where(and(eq(agentRunSources.runId, run.id), eq(agentRunSources.generation, generation)));
      if ((result.sourceIds ?? []).some((sourceId) => !evidence.some((source) => source.sourceId === sourceId))) throw new PublicHttpError(400, "AGENT_INVALID_EVIDENCE", "조회한 출처만 사용할 수 있습니다.");
      if (result.actionIds?.length) {
        const actions = await tx.select({ id: agentActions.id }).from(agentActions).where(and(eq(agentActions.runId, run.id), eq(agentActions.userId, run.userId), eq(agentActions.generation, generation), inArray(agentActions.id, result.actionIds)));
        if (actions.length !== new Set(result.actionIds).size) throw new PublicHttpError(400, "AGENT_INVALID_EVIDENCE", "이 실행에서 만든 변경안만 사용할 수 있습니다.");
      }
      if (run.kind === "today_digest" ? !context.freshness.complete || result.recommendations.some((item) => !context.tasks.some((task) => task.id === item.taskId)) : result.recommendations.some((item) => !evidence.some((row) => row.source.kind === "task" && row.source.id === item.taskId))) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "조회한 작업만 추천할 수 있습니다.");
      if (result.recommendations.length) {
        const current = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.userId, run.userId), isNull(tasks.deletedAt), inArray(tasks.id, result.recommendations.map((item) => item.taskId))));
        if (current.length !== result.recommendations.length) throw new PublicHttpError(400, "AGENT_INVALID_RESULT", "소유한 작업만 추천할 수 있습니다.");
      }
    }
    const [updated] = await tx.update(agentRuns).set({ status: "succeeded", result, runtimeBinding: binding, progress: progressFor(run, progressInput), finishedAt: now, leaseUntil: null, updatedAt: now }).where(eq(agentRuns.id, id)).returning();
    await event(tx, updated, "succeeded", now);
    return hydrated(tx, updated);
  });
}
export async function failAgentRun(workerId: string, id: string, generation: number, input: unknown, now = new Date(), progressInput?: unknown) {
  const errorCode = agentFailureCodeSchema.parse(input);
  return locked(async (tx) => {
    const [cancelled] = await tx.select().from(agentRuns).where(and(eq(agentRuns.id, id), eq(agentRuns.workerId, workerId), eq(agentRuns.generation, generation), eq(agentRuns.status, "cancelled")));
    if (cancelled) {
      const final = progressFor(cancelled, progressInput);
      if (final) await tx.update(agentRuns).set({ progress: { ...final, draftText: cancelled.progress?.draftText ?? "" }, updatedAt: now }).where(eq(agentRuns.id, id));
      return dto({ ...cancelled, progress: final ? { ...final, draftText: cancelled.progress?.draftText ?? "" } : null });
    }
    const run = await lease(tx, workerId, id, generation, now);
    const retry = errorCode !== "invalid_result" && run.attempts < AGENT_LIMITS.attempts;
    const [updated] = await tx.update(agentRuns).set({ status: retry ? "queued" : "failed", errorCode, progress: progressFor(run, progressInput), workerId: null, leaseUntil: null, deadlineAt: null, finishedAt: retry ? null : now, updatedAt: now }).where(eq(agentRuns.id, id)).returning();
    await event(tx, updated, retry ? "retrying" : "failed", now);
    return dto(updated);
  });
}
