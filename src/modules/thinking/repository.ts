import "server-only";

import { and, asc, desc, eq, ilike, inArray, isNull, notExists, sql } from "drizzle-orm";
import type { z } from "zod";

import { getDb } from "@/db/client";
import { documents, projects, thinkingEvents, thinkingProjectLinks, thinkingRelations, thinkingSources, thinkingThoughts } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { listCustomEmojis } from "@/modules/knowledge/custom-emojis";
import { normalizeKnowledgeBody } from "@/modules/knowledge/domain";
import { createDocument, deleteDocument } from "@/modules/knowledge/repository";
import { searchPattern } from "@/modules/search/types";
import type { createRelationSchema, createThoughtSchema, updateThoughtSchema } from "@/modules/thinking/schemas";
import {
  getLinkedThoughtRow,
  getLinkedThoughtRows,
  getOwnedThinkingProject,
  listLinkedThoughtRows,
  projectFields,
  relationFields,
  toThinkingRelation,
  toThinkingThought,
  withThinkingWrite,
  writeThinkingEvent,
  type ThinkingTransaction,
} from "@/modules/thinking/storage";
import { thinkingDocumentText } from "@/modules/thinking/text";
import type { ThinkingCandidate, ThinkingDetail, ThinkingWorkspace } from "@/modules/thinking/types";

type CreateThought = z.infer<typeof createThoughtSchema>;
type CreateRelation = z.infer<typeof createRelationSchema>;

export async function getThinkingWorkspace(userId: string, projectId: string): Promise<ThinkingWorkspace> {
  const db = getDb();
  const project = await getOwnedThinkingProject(db, userId, projectId);
  const [rows, relations] = await Promise.all([
    listLinkedThoughtRows(db, userId, projectId),
    db.select(relationFields).from(thinkingRelations)
      .where(and(eq(thinkingRelations.userId, userId), eq(thinkingRelations.projectId, projectId), isNull(thinkingRelations.deletedAt)))
      .orderBy(desc(thinkingRelations.createdAt), asc(thinkingRelations.id)),
  ]);
  const thoughtIds = new Set(rows.map(({ id }) => id));
  return {
    project,
    thoughts: rows.map(toThinkingThought),
    relations: relations.filter((relation) => thoughtIds.has(relation.fromThoughtId) && thoughtIds.has(relation.toThoughtId)).map(toThinkingRelation),
  };
}

export async function listThinkingCandidates(userId: string, projectId: string, query?: string): Promise<ThinkingCandidate[]> {
  const db = getDb();
  await getOwnedThinkingProject(db, userId, projectId);
  const rows = await db.select({ id: documents.id, title: documents.title, kind: thinkingThoughts.kind, updatedAt: documents.updatedAt })
    .from(documents)
    .leftJoin(thinkingThoughts, and(eq(thinkingThoughts.documentId, documents.id), eq(thinkingThoughts.userId, userId)))
    .where(and(
      eq(documents.userId, userId),
      isNull(documents.deletedAt),
      query ? ilike(documents.title, searchPattern(query)) : undefined,
      notExists(db.select({ id: thinkingProjectLinks.id }).from(thinkingProjectLinks).where(and(
        eq(thinkingProjectLinks.userId, userId),
        eq(thinkingProjectLinks.projectId, projectId),
        eq(thinkingProjectLinks.thoughtId, documents.id),
        isNull(thinkingProjectLinks.deletedAt),
      ))),
    )).orderBy(desc(documents.updatedAt), asc(documents.id)).limit(40);
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}

export async function getThinkingDetail(userId: string, projectId: string, thoughtId: string): Promise<ThinkingDetail> {
  const db = getDb();
  await getOwnedThinkingProject(db, userId, projectId);
  const row = await getLinkedThoughtRow(db, userId, projectId, thoughtId, { includeDeleted: true });
  const [links, sources, events, customEmojis] = await Promise.all([
    db.select({ id: thinkingProjectLinks.id, project: projectFields }).from(thinkingProjectLinks)
      .innerJoin(projects, and(eq(projects.id, thinkingProjectLinks.projectId), eq(projects.userId, userId), isNull(projects.deletedAt)))
      .where(and(eq(thinkingProjectLinks.userId, userId), eq(thinkingProjectLinks.thoughtId, thoughtId), isNull(thinkingProjectLinks.deletedAt)))
      .orderBy(asc(projects.name), asc(projects.id)),
    db.select({ id: thinkingSources.id, snapshot: thinkingSources.snapshot, createdAt: thinkingSources.createdAt }).from(thinkingSources)
      .where(and(eq(thinkingSources.userId, userId), eq(thinkingSources.thoughtId, thoughtId)))
      .orderBy(desc(thinkingSources.createdAt), asc(thinkingSources.id)),
    db.select({
      id: thinkingEvents.id, type: thinkingEvents.type, payload: thinkingEvents.payload, projectId: thinkingEvents.projectId, createdAt: thinkingEvents.createdAt,
    }).from(thinkingEvents)
      .where(and(eq(thinkingEvents.userId, userId), eq(thinkingEvents.thoughtId, thoughtId)))
      .orderBy(desc(thinkingEvents.createdAt), asc(thinkingEvents.id)),
    listCustomEmojis(userId),
  ]);
  const { id, title, body, gameId, parentId, icon, iconAssetId, coverAssetId, coverPosition, isHome, updatedAt, deletedAt } = row.document;
  const normalizedBody = normalizeKnowledgeBody(body);
  return {
    thought: toThinkingThought(row),
    document: {
      id, title, gameId, parentId, icon, iconAssetId, coverAssetId, coverPosition, isHome, body: normalizedBody,
      updatedAt: updatedAt.toISOString(), deletedAt: deletedAt?.toISOString() ?? null,
    },
    links,
    sources: sources.map((source) => ({ ...source, createdAt: source.createdAt.toISOString() })),
    events: events.map((event) => ({ ...event, createdAt: event.createdAt.toISOString() })),
    customEmojis,
    fullText: thinkingDocumentText(normalizedBody),
  };
}

export function createThinkingThought(userId: string, projectId: string, input: CreateThought) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    const id = await insertThinkingThought(tx, userId, projectId, input, new Date());
    return toThinkingThought(await getLinkedThoughtRow(tx, userId, projectId, id));
  });
}

export async function insertThinkingThought(
  tx: ThinkingTransaction, userId: string, projectId: string, input: CreateThought, now: Date,
  proposalId?: string,
) {
  const document = await createDocument(userId, { title: input.title, body: input.body }, tx);
  await tx.insert(thinkingThoughts).values({
    documentId: document.id, userId, kind: input.kind, summary: input.summary ?? "", createdAt: now, updatedAt: now,
  });
  await tx.insert(thinkingProjectLinks).values({ userId, projectId, thoughtId: document.id, createdAt: now, updatedAt: now });
  await writeThinkingEvent(tx, userId, projectId, document.id, proposalId ? "proposal_applied" : "thought_created", {
    kind: input.kind, title: input.title, ...(proposalId ? { proposalId } : {}),
  }, now);
  return document.id;
}

export function linkThinkingDocument(userId: string, projectId: string, documentId: string) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    const [document] = await tx.select({ id: documents.id }).from(documents)
      .where(and(eq(documents.userId, userId), eq(documents.id, documentId), isNull(documents.deletedAt))).for("share");
    if (!document) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");
    const now = new Date();
    await tx.insert(thinkingThoughts).values({ documentId, userId, kind: "note", summary: "", createdAt: now, updatedAt: now })
      .onConflictDoNothing({ target: thinkingThoughts.documentId });
    const [link] = await tx.insert(thinkingProjectLinks).values({ userId, projectId, thoughtId: documentId, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [thinkingProjectLinks.userId, thinkingProjectLinks.thoughtId, thinkingProjectLinks.projectId],
        set: { deletedAt: null, updatedAt: now },
        setWhere: sql`${thinkingProjectLinks.deletedAt} is not null`,
      }).returning({ id: thinkingProjectLinks.id });
    if (link) await writeThinkingEvent(tx, userId, projectId, documentId, "project_linked", { linkId: link.id }, now);
    return toThinkingThought(await getLinkedThoughtRow(tx, userId, projectId, documentId));
  });
}

export function unlinkThinkingThought(userId: string, projectId: string, thoughtId: string) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    const now = new Date();
    const [link] = await tx.update(thinkingProjectLinks).set({ deletedAt: now, updatedAt: now })
      .where(and(eq(thinkingProjectLinks.userId, userId), eq(thinkingProjectLinks.projectId, projectId),
        eq(thinkingProjectLinks.thoughtId, thoughtId), isNull(thinkingProjectLinks.deletedAt)))
      .returning({ id: thinkingProjectLinks.id });
    if (!link) throw new PublicHttpError(404, "THOUGHT_NOT_FOUND", "이 프로젝트에 연결된 생각을 찾을 수 없습니다.");
    await writeThinkingEvent(tx, userId, projectId, thoughtId, "project_unlinked", { linkId: link.id }, now);
  });
}

export function trashThinkingThought(userId: string, projectId: string, thoughtId: string) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    await getLinkedThoughtRow(tx, userId, projectId, thoughtId, { lock: true });
    const { ids, deletedAt } = await deleteDocument(userId, thoughtId, tx);
    const affected = await tx.select({ id: thinkingThoughts.documentId }).from(thinkingThoughts)
      .where(and(eq(thinkingThoughts.userId, userId), inArray(thinkingThoughts.documentId, ids)));
    await tx.insert(thinkingEvents).values(affected.map(({ id }) => ({
      userId, projectId, thoughtId: id, type: "original_trashed", payload: { rootDocumentId: thoughtId }, createdAt: deletedAt,
    })));
  });
}

export function updateThinkingThought(userId: string, projectId: string, thoughtId: string, input: z.infer<typeof updateThoughtSchema>) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    const row = await getLinkedThoughtRow(tx, userId, projectId, thoughtId, { lock: true });
    if (row.revision !== input.revision) {
      throw new PublicHttpError(409, "THOUGHT_CONFLICT", "다른 곳에서 생각이 먼저 수정되었습니다. 새로고침해 주세요.", { revision: row.revision });
    }

    const now = new Date();
    const kind = input.kind ?? row.kind;
    const summary = input.summary ?? row.summary;
    const metadataChanged = kind !== row.kind || summary !== row.summary;
    if (input.decisionStatus === "confirmed" && kind !== "decision") {
      throw new PublicHttpError(422, "THINKING_DECISION_REQUIRED", "결정 유형의 생각만 확정할 수 있습니다.");
    }
    const decisionStatus = input.decisionStatus ?? (metadataChanged ? "unconfirmed" : row.decisionStatus);
    const confirmedDocumentRevision = decisionStatus === "confirmed" ? row.documentRevision : null;
    const statusChanged = decisionStatus !== row.decisionStatus || confirmedDocumentRevision !== row.confirmedDocumentRevision;
    if (!metadataChanged && !statusChanged) return toThinkingThought(row);
    const body = normalizeKnowledgeBody(row.document.body);
    if (decisionStatus === "confirmed" && !summary.trim() && !thinkingDocumentText(body).trim()) {
      throw new PublicHttpError(422, "THINKING_DECISION_EMPTY", "확정할 결정 내용을 본문이나 요약에 작성해 주세요.");
    }

    await tx.update(thinkingThoughts).set({
      kind, summary, decisionStatus, confirmedDocumentRevision, revision: sql`${thinkingThoughts.revision} + 1`, updatedAt: now,
    }).where(and(eq(thinkingThoughts.userId, userId), eq(thinkingThoughts.documentId, thoughtId)));

    if (metadataChanged) {
      await writeThinkingEvent(tx, userId, projectId, thoughtId, "metadata_updated", {
        kind, summary, previousKind: row.kind, previousSummary: row.summary, basisRevision: row.revision,
      }, now);
    }
    if (decisionStatus === "confirmed") {
      const sources = await tx.select({ snapshot: thinkingSources.snapshot }).from(thinkingSources)
        .where(and(eq(thinkingSources.userId, userId), eq(thinkingSources.thoughtId, thoughtId)));
      await writeThinkingEvent(tx, userId, projectId, thoughtId, "decision_confirmed", {
        basisRevision: row.revision, documentRevision: row.documentRevision, title: row.title, body, summary, sources: sources.map(({ snapshot }) => snapshot),
      }, now);
    } else if (row.decisionStatus === "confirmed") {
      await writeThinkingEvent(tx, userId, projectId, thoughtId, input.decisionStatus === "unconfirmed" ? "decision_withdrawn" : "decision_reopened", {
        basisRevision: row.revision, previouslyConfirmedDocumentRevision: row.confirmedDocumentRevision,
      }, now);
    }
    return toThinkingThought(await getLinkedThoughtRow(tx, userId, projectId, thoughtId));
  });
}

export function createThinkingRelation(userId: string, projectId: string, input: CreateRelation) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    const rows = await getLinkedThoughtRows(tx, userId, projectId, [input.fromThoughtId, input.toThoughtId], { lock: true });
    if (rows.length !== 2) throw new PublicHttpError(404, "THOUGHT_NOT_FOUND", "관계의 양쪽 생각을 이 프로젝트에 연결해 주세요.");
    return toThinkingRelation(await upsertThinkingRelation(tx, userId, projectId, input, new Date()));
  });
}

export async function upsertThinkingRelation(
  tx: ThinkingTransaction, userId: string, projectId: string, input: CreateRelation, now: Date,
  proposalId?: string,
) {
  const [changed] = await tx.insert(thinkingRelations).values({ userId, projectId, ...input, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: [thinkingRelations.userId, thinkingRelations.projectId, thinkingRelations.fromThoughtId, thinkingRelations.toThoughtId, thinkingRelations.kind],
      set: { deletedAt: null, updatedAt: now },
      setWhere: sql`${thinkingRelations.deletedAt} is not null`,
    }).returning(relationFields);
  if (changed) {
    await recordRelationEvent(tx, userId, projectId, changed, now, "relation_linked", proposalId);
    return changed;
  }
  const [existing] = await tx.select(relationFields).from(thinkingRelations).where(and(
    eq(thinkingRelations.userId, userId), eq(thinkingRelations.projectId, projectId),
    eq(thinkingRelations.fromThoughtId, input.fromThoughtId), eq(thinkingRelations.toThoughtId, input.toThoughtId),
    eq(thinkingRelations.kind, input.kind), isNull(thinkingRelations.deletedAt),
  ));
  if (!existing) throw new Error("생각 관계를 다시 불러오지 못했습니다.");
  return existing;
}

export function unlinkThinkingRelation(userId: string, projectId: string, relationId: string) {
  return withThinkingWrite(userId, async (tx) => {
    await getOwnedThinkingProject(tx, userId, projectId, true);
    const now = new Date();
    const [row] = await tx.update(thinkingRelations).set({ deletedAt: now, updatedAt: now })
      .where(and(eq(thinkingRelations.id, relationId), eq(thinkingRelations.userId, userId),
        eq(thinkingRelations.projectId, projectId), isNull(thinkingRelations.deletedAt))).returning(relationFields);
    if (!row) throw new PublicHttpError(404, "THINKING_RELATION_NOT_FOUND", "이 프로젝트의 생각 관계를 찾을 수 없습니다.");
    await recordRelationEvent(tx, userId, projectId, row, now, "relation_unlinked");
  });
}

function recordRelationEvent(
  tx: ThinkingTransaction, userId: string, projectId: string,
  row: { id: string; fromThoughtId: string; toThoughtId: string; kind: CreateRelation["kind"] },
  now: Date, type: string, proposalId?: string,
) {
  const payload = { relationId: row.id, fromThoughtId: row.fromThoughtId, toThoughtId: row.toThoughtId, kind: row.kind, ...(proposalId ? { proposalId } : {}) };
  return tx.insert(thinkingEvents).values([row.fromThoughtId, row.toThoughtId].map((thoughtId) => ({
    userId, projectId, thoughtId, type, payload, createdAt: now,
  })));
}
