import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { documents, projects, thinkingEvents, thinkingProjectLinks, thinkingRelations, thinkingThoughts } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type { ThinkingProject, ThinkingRelation, ThinkingThought } from "@/modules/thinking/types";

type Database = ReturnType<typeof getDb>;
export type ThinkingTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export const projectFields = { id: projects.id, name: projects.name, icon: projects.icon, color: projects.color };

export async function getOwnedThinkingProject(
  database: Database | ThinkingTransaction,
  userId: string,
  projectId: string,
  lock = false,
): Promise<ThinkingProject> {
  const query = database.select(projectFields).from(projects)
    .where(and(eq(projects.userId, userId), eq(projects.id, projectId), isNull(projects.deletedAt)));
  const [project] = await (lock ? query.for("share") : query);
  if (!project) throw new PublicHttpError(404, "PROJECT_NOT_FOUND", "프로젝트를 찾을 수 없습니다.");
  return project;
}

// Serializes writes per user, including use of a request ID on different
// proposals and restore's read/merge of current thinking rows.
export async function lockThinkingWrites(tx: ThinkingTransaction, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`thinking:${userId}`}, 0))`);
}

export function withThinkingWrite<T>(userId: string, write: (tx: ThinkingTransaction) => Promise<T>) {
  return getDb().transaction(async (tx) => {
    await lockThinkingWrites(tx, userId);
    return write(tx);
  });
}

// The document timestamp and content participate, so same-millisecond edits and
// a restore of different body data cannot masquerade as the current version.
// Millisecond precision matches the Date values that back up current rows.
export const documentRevision = sql<string>`md5(jsonb_build_array(
  ${documents.title}, ${documents.body}, extract(epoch from date_trunc('milliseconds', ${documents.updatedAt}))
)::text)`;
const thoughtRevision = sql<string>`md5(concat(${documentRevision}, ':', ${thinkingThoughts.revision}))`;

export const thoughtFields = {
  id: documents.id,
  title: documents.title,
  icon: documents.icon,
  iconAssetId: documents.iconAssetId,
  kind: thinkingThoughts.kind,
  summary: thinkingThoughts.summary,
  revision: thoughtRevision,
  decisionStatus: thinkingThoughts.decisionStatus,
  confirmedDocumentRevision: thinkingThoughts.confirmedDocumentRevision,
  documentRevision,
  createdAt: thinkingThoughts.createdAt,
  updatedAt: sql<Date>`greatest(${documents.updatedAt}, ${thinkingThoughts.updatedAt})`.mapWith(documents.updatedAt),
};

type ThoughtRow = Omit<ThinkingThought, "createdAt" | "updatedAt" | "decisionNeedsReview"> & {
  createdAt: Date;
  updatedAt: Date;
  confirmedDocumentRevision: string | null;
  documentRevision: string;
};

export function toThinkingThought(row: ThoughtRow): ThinkingThought {
  const decisionNeedsReview = row.decisionStatus === "confirmed" && row.confirmedDocumentRevision !== row.documentRevision;
  return {
    id: row.id,
    title: row.title,
    icon: row.icon,
    iconAssetId: row.iconAssetId,
    kind: row.kind,
    summary: row.summary,
    revision: row.revision,
    decisionStatus: decisionNeedsReview ? "unconfirmed" : row.decisionStatus,
    decisionNeedsReview,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function listLinkedThoughtRows(database: Database, userId: string, projectId: string) {
  return database.select(thoughtFields).from(thinkingProjectLinks)
    .innerJoin(thinkingThoughts, linkedThoughtOwner(userId))
    .innerJoin(documents, originalDocumentOwner(userId))
    .where(and(activeMembership(userId, projectId), isNull(documents.deletedAt)))
    .orderBy(desc(thoughtFields.updatedAt), asc(documents.id));
}

export function getLinkedThoughtRows(
  database: Database | ThinkingTransaction,
  userId: string,
  projectId: string,
  ids: string[],
  options: { includeDeleted?: boolean; lock?: boolean } = {},
) {
  const query = database.select({ ...thoughtFields, document: documents }).from(thinkingProjectLinks)
    .innerJoin(thinkingThoughts, linkedThoughtOwner(userId))
    .innerJoin(documents, originalDocumentOwner(userId))
    .where(and(
      activeMembership(userId, projectId),
      options.includeDeleted ? undefined : isNull(documents.deletedAt),
      inArray(documents.id, ids),
    )).orderBy(asc(documents.id));
  return options.lock ? query.for("share", { of: documents }) : query;
}

function linkedThoughtOwner(userId: string) {
  return and(eq(thinkingThoughts.userId, userId), eq(thinkingThoughts.documentId, thinkingProjectLinks.thoughtId));
}

function originalDocumentOwner(userId: string) {
  return and(eq(documents.userId, userId), eq(documents.id, thinkingThoughts.documentId));
}

function activeMembership(userId: string, projectId: string) {
  return and(eq(thinkingProjectLinks.userId, userId), eq(thinkingProjectLinks.projectId, projectId), isNull(thinkingProjectLinks.deletedAt));
}

export async function getLinkedThoughtRow(
  database: Database | ThinkingTransaction,
  userId: string,
  projectId: string,
  thoughtId: string,
  options?: { includeDeleted?: boolean; lock?: boolean },
) {
  const [row] = await getLinkedThoughtRows(database, userId, projectId, [thoughtId], options);
  if (!row) throw new PublicHttpError(404, "THOUGHT_NOT_FOUND", "이 프로젝트에 연결된 생각을 찾을 수 없습니다.");
  return row;
}

export const relationFields = {
  id: thinkingRelations.id,
  fromThoughtId: thinkingRelations.fromThoughtId,
  toThoughtId: thinkingRelations.toThoughtId,
  kind: thinkingRelations.kind,
  createdAt: thinkingRelations.createdAt,
};

export function toThinkingRelation(row: Omit<ThinkingRelation, "createdAt"> & { createdAt: Date }): ThinkingRelation {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

export function writeThinkingEvent(
  tx: ThinkingTransaction,
  userId: string,
  projectId: string,
  thoughtId: string | null,
  type: string,
  payload: Record<string, unknown>,
  createdAt: Date,
) {
  return tx.insert(thinkingEvents).values({ userId, projectId, thoughtId, type, payload, createdAt });
}
