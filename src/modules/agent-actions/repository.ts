import "server-only";

import { createHash } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { agentActions, agentRuns, documents, tasks, users } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { assertAgentChatEnabled } from "@/modules/agent-auth/capabilities";
import { assertRunningChat, getRecordedSource, readCurrentSource, type AgentTransaction } from "@/modules/agent-tools/retrieval";
import { proposeAgentActionSchema, type AgentActionInput } from "@/modules/agent-tools/schemas";
import type { AgentSource, AgentToolContext } from "@/modules/agent-tools/types";
import { createDocument, updateDocument } from "@/modules/knowledge/repository";
import { knowledgeDocumentHref } from "@/modules/knowledge/paths";
import { withWorkReminderTransaction } from "@/modules/notifications/repository";
import { getDateKey } from "@/modules/tasks/domain";
import { createTaskInTransaction, updateTaskInTransaction } from "@/modules/tasks/repository";
import { createTaskSchema } from "@/modules/tasks/schemas";
import { agentMarkdownBody } from "./markdown";

type Action = typeof agentActions.$inferSelect;
export type AgentActionDto = ReturnType<typeof dto>;
function dto(row: Action) {
  return { id: row.id, runId: row.runId, generation: row.generation, kind: row.kind, payload: row.payload, payloadHash: row.payloadHash, status: row.status, applicationResult: row.applicationResult, createdAt: row.createdAt.toISOString(), appliedAt: row.appliedAt?.toISOString() ?? null };
}
function conflict() { return new PublicHttpError(409, "AGENT_ACTION_CONFLICT", "제안의 실행 상태나 내용이 변경되었습니다."); }
const OPEN_STATUSES = new Set(["inbox", "active", "waiting", "someday"]);

async function target(tx: AgentTransaction, context: AgentToolContext, input: AgentActionInput): Promise<AgentSource | null> {
  if (!("sourceId" in input)) return null;
  const saved = await getRecordedSource(tx, context, input.sourceId);
  if (saved.kind !== (input.kind === "knowledge_update" ? "document" : "task")) throw new PublicHttpError(400, "AGENT_ACTION_SOURCE_KIND", "제안의 대상 종류가 올바르지 않습니다.");
  if (input.kind === "knowledge_update") await tx.select({ id: documents.id }).from(documents).where(and(eq(documents.id, saved.id), eq(documents.userId, context.userId), isNull(documents.deletedAt))).for("update");
  else await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.id, saved.id), eq(tasks.userId, context.userId), isNull(tasks.deletedAt))).for("update");
  await readCurrentSource(tx, context.userId, saved);
  return saved;
}
async function preview(tx: AgentTransaction, userId: string, input: AgentActionInput, saved: AgentSource | null) {
  switch (input.kind) {
    case "knowledge_create": return { operation: "create", after: { title: input.title, contentMarkdown: input.contentMarkdown } };
    case "task_create": return { operation: "create", after: { title: input.title, notes: input.notes ?? null, status: input.status } };
    case "knowledge_update": {
      const [row] = await tx.select({ title: documents.title, content: documents.plainText }).from(documents).where(and(eq(documents.id, saved!.id), eq(documents.userId, userId), isNull(documents.deletedAt))).limit(1);
      if (!row) throw conflict();
      if (row.content.length > 20_000) throw new PublicHttpError(422, "AGENT_ACTION_REVIEW_TOO_LARGE", "긴 문서는 BASE 문서 편집기에서 수정해주세요.");
      return { operation: "replace", sourceUrl: saved!.url, before: row, after: { title: input.title ?? row.title, contentMarkdown: input.contentMarkdown } };
    }
    case "task_move": {
      const [row] = await tx.select({ title: tasks.title, status: tasks.status, plannedOn: tasks.plannedOn, waitingFor: tasks.waitingFor }).from(tasks).where(and(eq(tasks.id, saved!.id), eq(tasks.userId, userId), isNull(tasks.deletedAt))).limit(1);
      if (!row || !OPEN_STATUSES.has(row.status)) throw new PublicHttpError(409, "AGENT_ACTION_TASK_CLOSED", "진행 중인 작업만 이동할 수 있습니다.");
      if (input.status === "waiting" && !row.waitingFor?.trim()) throw new PublicHttpError(400, "WAITING_FOR_REQUIRED", "기다리는 조건이 없는 작업은 대기 상태로 옮길 수 없습니다.");
      return { operation: "move", sourceUrl: saved!.url, before: { title: row.title, status: row.status, plannedOn: row.plannedOn }, after: { title: row.title, status: input.status ?? row.status, plannedOn: input.plannedOn } };
    }
  }
}

export async function proposeAgentAction(context: AgentToolContext, args: unknown) {
  const input = proposeAgentActionSchema.parse(args);
  assertAgentChatEnabled(context.userId);
  return getDb().transaction(async (tx) => {
    await assertRunningChat(tx, context);
    const saved = await target(tx, context, input);
    const payload = { input, preview: await preview(tx, context.userId, input, saved) };
    if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 48_000) throw new PublicHttpError(422, "AGENT_ACTION_REVIEW_TOO_LARGE", "제안 내용이 너무 큽니다. 변경 범위를 줄여주세요.");
    const payloadHash = createHash("sha256").update(JSON.stringify({ runId: context.runId, generation: context.generation, payload, expectedRevision: saved?.revision ?? null })).digest("hex");
    const [existing] = await tx.select().from(agentActions).where(and(eq(agentActions.userId, context.userId), eq(agentActions.runId, context.runId!), eq(agentActions.generation, context.generation!), eq(agentActions.payloadHash, payloadHash))).limit(1);
    if (existing) return { actionId: existing.id, ...dto(existing), requiresBrowserApproval: true };
    const count = await tx.select({ id: agentActions.id }).from(agentActions).where(and(eq(agentActions.runId, context.runId!), eq(agentActions.generation, context.generation!))).limit(9);
    if (count.length >= 8) throw new PublicHttpError(422, "AGENT_ACTION_LIMIT", "한 답변에서 제안할 수 있는 변경 한도를 초과했습니다.");
    const [row] = await tx.insert(agentActions).values({ userId: context.userId, runId: context.runId!, generation: context.generation!, kind: input.kind, payload, sourceId: saved?.sourceId ?? null, expectedRevision: saved?.revision ?? null, payloadHash }).returning();
    return { actionId: row.id, ...dto(row), requiresBrowserApproval: true };
  });
}

export async function listRunActions(userId: string, runId: string, generation: number): Promise<AgentActionDto[]> {
  return (await getDb().select().from(agentActions).where(and(eq(agentActions.userId, userId), eq(agentActions.runId, runId), eq(agentActions.generation, generation))).orderBy(asc(agentActions.createdAt), asc(agentActions.id)).limit(8)).map(dto);
}

async function lockedAction(tx: AgentTransaction, userId: string, id: string, expectedHash: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('life-os-agent-runs-v1'))`);
  const [action] = await tx.select().from(agentActions).where(and(eq(agentActions.id, id), eq(agentActions.userId, userId))).for("update");
  if (!action) throw new PublicHttpError(404, "AGENT_ACTION_NOT_FOUND", "변경 제안을 찾을 수 없습니다.");
  if (action.payloadHash !== expectedHash) throw conflict();
  const [run] = await tx.select().from(agentRuns).where(and(eq(agentRuns.id, action.runId), eq(agentRuns.userId, userId))).for("update");
  if (!run || run.kind !== "chat_turn" || run.status !== "succeeded" || run.generation !== action.generation || run.cancelRequestedAt || !run.result?.actionIds?.includes(action.id)) throw conflict();
  return action;
}

export async function approveAgentAction(userId: string, id: string, input: { expectedHash: string }) {
  assertAgentChatEnabled(userId);
  return withWorkReminderTransaction(userId, async (tx, sync) => {
    const action = await lockedAction(tx, userId, id, input.expectedHash);
    if (action.status === "applied" && action.applicationResult) return { action: dto(action), application: action.applicationResult };
    if (action.status !== "pending") throw conflict();
    const parsed = proposeAgentActionSchema.parse(action.payload.input);
    if (parsed.kind !== action.kind) throw conflict();
    const context = { userId, runId: action.runId, generation: action.generation };
    let saved: AgentSource | null = null;
    if ("sourceId" in parsed) {
      if (parsed.sourceId !== action.sourceId) throw conflict();
      saved = await getRecordedSource(tx, context, parsed.sourceId);
      if (saved.revision !== action.expectedRevision || saved.kind !== (parsed.kind === "knowledge_update" ? "document" : "task")) throw conflict();
      if (parsed.kind === "knowledge_update") {
        const [row] = await tx.select({ id: documents.id }).from(documents).where(and(eq(documents.id, saved.id), eq(documents.userId, userId), isNull(documents.deletedAt))).for("update");
        if (!row) throw conflict();
      } else {
        const [row] = await tx.select({ id: tasks.id, status: tasks.status }).from(tasks).where(and(eq(tasks.id, saved.id), eq(tasks.userId, userId), isNull(tasks.deletedAt))).for("update");
        if (!row || !OPEN_STATUSES.has(row.status)) throw conflict();
      }
      await readCurrentSource(tx, userId, saved);
    }
    const [user] = await tx.select({ timeZone: users.timeZone }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw conflict();
    const now = new Date();
    let application: NonNullable<Action["applicationResult"]>;
    switch (parsed.kind) {
      case "knowledge_create": {
        const document = await createDocument(userId, { title: parsed.title, body: agentMarkdownBody(parsed.contentMarkdown) }, tx);
        application = { id: document.id, title: document.title, url: knowledgeDocumentHref(document) };
        break;
      }
      case "knowledge_update": {
        const [current] = await tx.select({ updatedAt: documents.updatedAt }).from(documents).where(and(eq(documents.id, saved!.id), eq(documents.userId, userId))).limit(1);
        const document = await updateDocument(userId, saved!.id, { ...(parsed.title === undefined ? {} : { title: parsed.title }), body: agentMarkdownBody(parsed.contentMarkdown), baseUpdatedAt: current.updatedAt.toISOString() }, tx);
        application = { id: document.id, title: document.title, url: knowledgeDocumentHref(document) };
        break;
      }
      case "task_create": {
        const task = await createTaskInTransaction(userId, createTaskSchema.parse(parsed), { minimumDate: getDateKey(now, user.timeZone) }, tx, sync);
        application = { id: task.id, title: task.title, url: `/tasks?taskId=${task.id}` };
        break;
      }
      case "task_move": {
        const result = await updateTaskInTransaction(userId, saved!.id, { plannedOn: parsed.plannedOn, ...(parsed.status === undefined ? {} : { status: parsed.status }) }, { minimumDate: getDateKey(now, user.timeZone), hierarchyConfirmed: false }, tx, sync);
        if (result.recurringCompletion) throw conflict();
        application = { id: result.updated.id, title: result.updated.title, url: `/tasks?taskId=${result.updated.id}` };
        break;
      }
    }
    const [applied] = await tx.update(agentActions).set({ status: "applied", applicationResult: application, appliedAt: now, updatedAt: now }).where(eq(agentActions.id, action.id)).returning();
    return { action: dto(applied), application };
  });
}

export async function rejectAgentAction(userId: string, id: string, input: { expectedHash: string }) {
  assertAgentChatEnabled(userId);
  return getDb().transaction(async (tx) => {
    const action = await lockedAction(tx, userId, id, input.expectedHash);
    if (action.status === "applied") throw conflict();
    if (action.status === "rejected") return dto(action);
    const [row] = await tx.update(agentActions).set({ status: "rejected", updatedAt: new Date() }).where(eq(agentActions.id, id)).returning();
    return dto(row);
  });
}
