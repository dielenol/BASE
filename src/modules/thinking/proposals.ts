import "server-only";

import { createHash } from "node:crypto";

import { and, desc, eq, or, sql } from "drizzle-orm";
import type { z } from "zod";

import { getDb } from "@/db/client";
import { thinkingApplications, thinkingProposals, thinkingSources } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { insertThinkingThought, upsertThinkingRelation } from "@/modules/thinking/repository";
import { applyThinkingProposalSchema, listThinkingProposalsSchema, thinkingContextSchema, thinkingProposalPayloadSchema } from "@/modules/thinking/schemas";
import {
  getLinkedThoughtRows,
  getOwnedThinkingProject,
  lockThinkingWrites,
  withThinkingWrite,
  writeThinkingEvent,
  type ThinkingTransaction,
} from "@/modules/thinking/storage";
import type { ThinkingApplicationResult, ThinkingContext, ThinkingProposal, ThinkingProposalPayload, ThinkingProposalSummary } from "@/modules/thinking/types";

type ProposalSelection = z.infer<typeof applyThinkingProposalSchema>;

export async function saveThinkingProposal(tx: ThinkingTransaction, input: {
  userId: string;
  projectId: string;
  runId: string;
  context: ThinkingContext;
  payload: ThinkingProposalPayload;
  now?: Date;
}): Promise<{ id: string }> {
  const { userId, projectId, runId, now = new Date() } = input;
  const context = thinkingContextSchema.parse(input.context);
  const payload = thinkingProposalPayloadSchema.parse(input.payload);
  if (context.projectId !== projectId) throw new PublicHttpError(422, "THINKING_PROJECT_MISMATCH", "제안과 맥락의 프로젝트가 다릅니다.");
  assertKnownEndpoints(payload, context);
  await lockThinkingWrites(tx, userId);
  const [proposal] = await tx.insert(thinkingProposals).values({
    userId, projectId, runId, context, payload, payloadHash: hash(payload), createdAt: now,
  }).returning({ id: thinkingProposals.id });
  await writeThinkingEvent(tx, userId, projectId, null, "proposal_generated", { proposalId: proposal.id, runId }, now);
  return proposal;
}

export async function listThinkingProposals(
  userId: string, projectId: string, input: z.infer<typeof listThinkingProposalsSchema>,
): Promise<{ proposals: ThinkingProposalSummary[]; hasMore: boolean }> {
  const { offset, limit } = listThinkingProposalsSchema.parse(input);
  const db = getDb();
  await getOwnedThinkingProject(db, userId, projectId);
  const rows = await db.select({
    id: thinkingProposals.id,
    status: thinkingProposals.status,
    createdAt: thinkingProposals.createdAt,
    thoughtCount: sql<number>`jsonb_array_length(${thinkingProposals.payload}->'thoughts')`,
    relationCount: sql<number>`jsonb_array_length(${thinkingProposals.payload}->'relations')`,
  }).from(thinkingProposals)
    .where(and(eq(thinkingProposals.userId, userId), eq(thinkingProposals.projectId, projectId)))
    .orderBy(desc(thinkingProposals.createdAt), desc(thinkingProposals.id))
    .limit(limit + 1).offset(offset);
  return {
    proposals: rows.slice(0, limit).map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    hasMore: rows.length > limit,
  };
}

export async function getThinkingProposal(userId: string, projectId: string, proposalId: string): Promise<ThinkingProposal> {
  const db = getDb();
  await getOwnedThinkingProject(db, userId, projectId);
  const [row] = await db.select({
    id: thinkingProposals.id, projectId: thinkingProposals.projectId, runId: thinkingProposals.runId,
    status: thinkingProposals.status, context: thinkingProposals.context, payload: thinkingProposals.payload,
    createdAt: thinkingProposals.createdAt, application: thinkingApplications.result,
  }).from(thinkingProposals)
    .leftJoin(thinkingApplications, and(eq(thinkingApplications.proposalId, thinkingProposals.id), eq(thinkingApplications.userId, userId)))
    .where(ownedProposal(userId, projectId, proposalId));
  if (!row) throw proposalNotFound();
  return { ...row, createdAt: row.createdAt.toISOString() };
}

export function applyThinkingProposal(userId: string, projectId: string, proposalId: string, input: ProposalSelection): Promise<ThinkingApplicationResult> {
  const selection = applyThinkingProposalSchema.parse(input);
  return withThinkingWrite(userId, async (tx) => {
    const [proposal] = await tx.select().from(thinkingProposals).where(ownedProposal(userId, projectId, proposalId)).for("update");
    if (!proposal) throw proposalNotFound();

    const selectionHash = hash({
      payloadHash: proposal.payloadHash,
      thoughtKeys: [...selection.thoughtKeys].sort(),
      relationKeys: [...selection.relationKeys].sort(),
    });
    const receipts = await tx.select().from(thinkingApplications).where(and(
      eq(thinkingApplications.userId, userId),
      or(eq(thinkingApplications.requestId, selection.requestId), eq(thinkingApplications.proposalId, proposalId)),
    ));
    const requested = receipts.find((receipt) => receipt.requestId === selection.requestId);
    if (requested && (requested.proposalId !== proposalId || requested.selectionHash !== selectionHash)) {
      throw new PublicHttpError(409, "THINKING_REQUEST_CONFLICT", "이미 다른 선택을 저장한 요청입니다. 새로고침해 주세요.");
    }
    const applied = receipts.find((receipt) => receipt.proposalId === proposalId);
    if (applied) {
      if (requested) return applied.result;
      throw new PublicHttpError(409, "THINKING_ALREADY_APPLIED", "이미 저장한 제안입니다. 저장 결과를 확인해 주세요.");
    }
    if (proposal.status !== "pending") throw new PublicHttpError(409, "THINKING_ALREADY_APPLIED", "이미 저장한 제안입니다.");

    await getOwnedThinkingProject(tx, userId, projectId, true);
    // A committed receipt survives a stale source or removed project, but the
    // first application must still match every source the AI actually used.
    const context = thinkingContextSchema.parse(proposal.context);
    const payload = thinkingProposalPayloadSchema.parse(proposal.payload);
    if (hash(payload) !== proposal.payloadHash || context.projectId !== projectId) {
      throw new PublicHttpError(409, "THINKING_PROPOSAL_CHANGED", "제안의 기준이 변경되었습니다. 다시 실행해 주세요.");
    }
    const { thoughts, relations } = selectedItems(payload, context, selection);
    const ids = context.sources.map(({ thoughtId }) => thoughtId);
    const rows = ids.length ? await getLinkedThoughtRows(tx, userId, projectId, ids, { lock: true }) : [];
    const revisions = new Map(rows.map(({ id, revision }) => [id, revision]));
    const stale = context.sources.find(({ thoughtId, revision }) => revisions.get(thoughtId) !== revision);
    if (stale) {
      throw new PublicHttpError(409, "THINKING_CONTEXT_STALE", "AI가 읽은 원문 또는 프로젝트 연결이 변경되었습니다. 새 맥락으로 다시 실행해 주세요.", { thoughtId: stale.thoughtId });
    }

    const now = new Date();
    const thoughtMap = new Map<string, string>();
    for (const thought of thoughts) {
      const id = await insertThinkingThought(tx, userId, projectId, {
        title: thought.title,
        kind: thought.kind,
        summary: thought.summary,
        body: { version: 1, blocks: thought.content.split(/\r?\n/).map((line) => ({ type: "paragraph", content: line })) },
      }, now, proposalId);
      thoughtMap.set(thought.key, id);
      if (context.sources.length) {
        await tx.insert(thinkingSources).values(context.sources.map((snapshot) => ({ userId, thoughtId: id, snapshot, createdAt: now })));
      }
    }

    const relationIds: string[] = [];
    for (const relation of relations) {
      const row = await upsertThinkingRelation(tx, userId, projectId, {
        fromThoughtId: thoughtMap.get(relation.from) ?? relation.from,
        toThoughtId: thoughtMap.get(relation.to) ?? relation.to,
        kind: relation.kind,
      }, now, proposalId);
      relationIds.push(row.id);
    }

    const result: ThinkingApplicationResult = { thoughtIds: [...thoughtMap.values()], relationIds, thoughtMap: Object.fromEntries(thoughtMap) };
    await tx.update(thinkingProposals).set({ status: "applied" }).where(ownedProposal(userId, projectId, proposalId));
    await tx.insert(thinkingApplications).values({ userId, proposalId, requestId: selection.requestId, selectionHash, result, createdAt: now });
    await writeThinkingEvent(tx, userId, projectId, null, "proposal_selection_applied", {
      proposalId, thoughtIds: result.thoughtIds, relationIds: result.relationIds,
    }, now);
    return result;
  });
}

function ownedProposal(userId: string, projectId: string, proposalId: string) {
  return and(eq(thinkingProposals.userId, userId), eq(thinkingProposals.projectId, projectId), eq(thinkingProposals.id, proposalId));
}

function proposalNotFound() {
  return new PublicHttpError(404, "THINKING_PROPOSAL_NOT_FOUND", "이 프로젝트의 제안을 찾을 수 없습니다.");
}

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function assertKnownEndpoints(payload: ThinkingProposalPayload, context: ThinkingContext) {
  const allowed = new Set([...payload.thoughts.map(({ key }) => key), ...context.sources.map(({ thoughtId }) => thoughtId)]);
  if (payload.relations.some(({ from, to }) => !allowed.has(from) || !allowed.has(to))) {
    throw new PublicHttpError(422, "THINKING_RELATION_ENDPOINT_INVALID", "제안된 관계는 선택한 원문 또는 새 생각을 연결해야 합니다.");
  }
}

function selectedItems(payload: ThinkingProposalPayload, context: ThinkingContext, selection: ProposalSelection) {
  assertKnownEndpoints(payload, context);
  const thoughtKeys = new Set(selection.thoughtKeys);
  const relationKeys = new Set(selection.relationKeys);
  const thoughts = payload.thoughts.filter(({ key }) => thoughtKeys.has(key));
  const relations = payload.relations.filter(({ key }) => relationKeys.has(key));
  if (thoughts.length !== thoughtKeys.size || relations.length !== relationKeys.size) {
    throw new PublicHttpError(422, "THINKING_SELECTION_INVALID", "제안에 없는 항목을 선택했습니다.");
  }
  const available = new Set([...thoughtKeys, ...context.sources.map(({ thoughtId }) => thoughtId)]);
  const missing = relations.find(({ from, to }) => !available.has(from) || !available.has(to));
  if (missing) {
    throw new PublicHttpError(422, "THINKING_SELECTION_DEPENDENCY", "관계에 필요한 새 생각을 함께 선택해 주세요.", { relationKey: missing.key });
  }
  return { thoughts, relations };
}
