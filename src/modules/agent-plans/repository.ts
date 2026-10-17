import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentProposals, agentRuns, calendarMutationQueue, externalEvents, timeBlocks } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { getTodayContext } from "@/modules/agent-tools/service";
import { applyPlanning, previewPlanningReadOnly } from "@/modules/planning/repository";
import { planningFingerprint } from "@/modules/planning/token";
import type { PlanningApplication } from "@/modules/planning/types";
import { approveAgentPlanSchema, createAgentPlanSchema } from "./schemas";
import type { AgentPlanDto, AgentPlanPreview } from "./types";

type Proposal = typeof agentProposals.$inferSelect;
type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
async function syncStatus(row: Proposal): Promise<AgentPlanDto["syncStatus"]> {
  if (!row.applicationResult) return null;
  const ids = row.applicationResult.timeBlockIds;
  if (!ids.length) return "unknown";
  return getDb().transaction(async (tx) => {
    const blocks = await tx.select().from(timeBlocks).where(and(eq(timeBlocks.userId, row.userId), inArray(timeBlocks.id, ids)));
    const eventIds = blocks.flatMap((block) => block.externalEventId ? [block.externalEventId] : []);
    const events = eventIds.length ? await tx.select().from(externalEvents).where(and(eq(externalEvents.userId, row.userId), inArray(externalEvents.id, eventIds))) : [];
    const intents = eventIds.length ? await tx.select().from(calendarMutationQueue).where(and(eq(calendarMutationQueue.userId, row.userId), inArray(calendarMutationQueue.externalEventId, eventIds))).orderBy(desc(calendarMutationQueue.createdAt), desc(calendarMutationQueue.id)) : [];
    const states = ids.map((id): Exclude<AgentPlanDto["syncStatus"], null> => {
      const block = blocks.find((item) => item.id === id);
      const event = events.find((item) => item.id === block?.externalEventId);
      const intent = intents.find((item) => item.externalEventId === event?.id);
      if (!block || !event || !intent) return "unknown";
      if ([block.syncState, event.syncState].some((state) => ["failed", "conflict", "deleted"].includes(state)) || block.syncError || event.syncError || event.recoveryRequired || event.deletedAt || ["failed", "conflict", "paused", "canceled"].includes(intent.status)) return "failed";
      if (block.syncState === "pending" || event.syncState === "pending" || ["pending", "processing"].includes(intent.status)) return "pending";
      return block.syncState === "synced" && event.syncState === "synced" && intent.status === "succeeded" ? "synced" : "unknown";
    });
    return states.includes("failed") ? "failed" : states.includes("unknown") ? "unknown" : states.includes("pending") ? "pending" : "synced";
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
async function dto(row: Proposal): Promise<AgentPlanDto> {
  return { id: row.id, runId: row.runId, status: row.status, payloadHash: row.payloadHash, expiresAt: row.expiresAt.toISOString(), preview: row.plannerPreview as AgentPlanPreview, selectedTaskIds: row.selectedTaskIds, applicationResult: row.applicationResult, syncStatus: await syncStatus(row) };
}
async function owned(tx: Transaction, userId: string, id: string) {
  const [row] = await tx.select().from(agentProposals).where(and(eq(agentProposals.id, id), eq(agentProposals.userId, userId))).for("update");
  if (!row) throw new PublicHttpError(404, "AGENT_PLAN_NOT_FOUND", "계획 제안을 찾을 수 없습니다.");
  return row;
}
export async function createAgentPlan(userId: string, runId: string, input: { mode: "current" | "next" }, now = new Date()): Promise<AgentPlanDto> {
  const { mode } = createAgentPlanSchema.parse(input);
  const [run] = await getDb().select().from(agentRuns).where(and(eq(agentRuns.id, runId), eq(agentRuns.userId, userId)));
  if (!run) throw new PublicHttpError(404, "AGENT_RUN_NOT_FOUND", "실행을 찾을 수 없습니다.");
  if (run.status !== "succeeded" || !run.result) throw new PublicHttpError(409, "AGENT_RUN_NOT_SUCCEEDED", "완료된 오늘 정리에서 계획을 만들어주세요.");
  const context = await getTodayContext(userId, now);
  if (!context.freshness.complete) throw new PublicHttpError(409, "AGENT_CONTEXT_INCOMPLETE", "최신 데이터를 확인한 뒤 계획을 다시 만들어주세요.", { warnings: context.freshness.warnings });
  const recommended = new Set(run.result.recommendations.map((item) => item.taskId));
  const planning = await previewPlanningReadOnly(userId, mode, now);
  const preview: AgentPlanPreview = { period: planning.period, timeZone: planning.timeZone, proposals: planning.proposals.filter((item) => recommended.has(item.taskId)), skipped: planning.skipped.filter((item) => recommended.has(item.taskId)) };
  if (!preview.proposals.length) throw new PublicHttpError(409, "AGENT_PLAN_UNAVAILABLE", "추천 작업을 배치할 수 없습니다. 작업 길이, 마감일과 빈 시간을 확인해주세요.");
  const payloadHash = planningFingerprint({ userId, runId, plannerToken: planning.token, preview });
  const [proposal] = await getDb().insert(agentProposals).values({ userId, runId, plannerToken: planning.token, plannerPreview: preview, payloadHash, expiresAt: new Date(planning.expiresAt), createdAt: now, updatedAt: now }).returning();
  return dto(proposal);
}
export async function listAgentPlans(userId: string, runId: string): Promise<AgentPlanDto[]> {
  const [run] = await getDb().select({ id: agentRuns.id }).from(agentRuns).where(and(eq(agentRuns.id, runId), eq(agentRuns.userId, userId)));
  if (!run) throw new PublicHttpError(404, "AGENT_RUN_NOT_FOUND", "실행을 찾을 수 없습니다.");
  return Promise.all((await getDb().select().from(agentProposals).where(and(eq(agentProposals.userId, userId), eq(agentProposals.runId, runId))).orderBy(desc(agentProposals.createdAt), desc(agentProposals.id)).limit(10)).map(dto));
}
export async function approveAgentPlan(userId: string, id: string, input: { taskIds: string[]; expectedHash: string }, now = new Date()): Promise<{ proposal: AgentPlanDto; application: PlanningApplication }> {
  const parsed = approveAgentPlanSchema.parse(input);
  const taskIds = [...parsed.taskIds].sort();
  const selectionHash = planningFingerprint(taskIds);
  const staged = await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`agent-plan:${userId}:${id}`}, 0))`);
    const row = await owned(tx, userId, id);
    if (row.payloadHash !== parsed.expectedHash) throw new PublicHttpError(409, "AGENT_PLAN_CHANGED", "변경된 제안을 다시 확인해주세요.");
    if (row.status === "rejected") throw new PublicHttpError(409, "AGENT_PLAN_REJECTED", "이미 거절한 제안입니다. 새 계획을 만들어주세요.");
    const preview = row.plannerPreview as AgentPlanPreview;
    if (taskIds.some((taskId) => !preview.proposals.some((proposal) => proposal.taskId === taskId))) throw new PublicHttpError(400, "INVALID_AGENT_PLAN_SELECTION", "제안에 있는 작업만 선택해주세요.");
    if (row.selectionHash !== null) {
      if (row.selectionHash !== selectionHash) throw new PublicHttpError(409, "AGENT_PLAN_SELECTION_LOCKED", "이미 승인한 선택을 바꿀 수 없습니다. 새 계획을 만들어주세요.");
      return row;
    }
    if (row.expiresAt <= now) throw new PublicHttpError(409, "AGENT_PLAN_EXPIRED", "계획 제안이 만료되었습니다. 새 계획을 만들어주세요.");
    const [approved] = await tx.update(agentProposals).set({ status: "approved", selectedTaskIds: taskIds, selectionHash, executionRequestId: randomUUID(), approvedAt: now, updatedAt: now }).where(eq(agentProposals.id, id)).returning();
    return approved;
  });
  // The planner's receipt owns the mutation. If this response or the derived
  // proposal update is lost, the same UUID and complete selection replay it.
  const application = await applyPlanning(userId, { token: staged.plannerToken, requestId: staged.executionRequestId!, taskIds }, now);
  const [applied] = await getDb().update(agentProposals).set({ status: "applied", applicationResult: application, updatedAt: now }).where(and(eq(agentProposals.id, id), eq(agentProposals.userId, userId), eq(agentProposals.selectionHash, selectionHash))).returning();
  if (!applied) throw new PublicHttpError(409, "AGENT_PLAN_CHANGED", "계획 적용 상태를 다시 확인해주세요.");
  return { proposal: await dto(applied), application };
}
export async function rejectAgentPlan(userId: string, id: string, now = new Date()): Promise<AgentPlanDto> {
  return getDb().transaction(async (tx) => {
    const row = await owned(tx, userId, id);
    if (row.status === "rejected") return dto(row);
    if (row.status !== "pending") throw new PublicHttpError(409, "AGENT_PLAN_ALREADY_APPROVED", "승인된 계획은 이 경로에서 취소할 수 없습니다.");
    const [rejected] = await tx.update(agentProposals).set({ status: "rejected", updatedAt: now }).where(eq(agentProposals.id, id)).returning();
    return dto(rejected);
  });
}
