import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { getDb } from "@/db/client";
import { documents, knowledgeFavorites } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";

export async function listKnowledgeFavorites(userId: string) {
  const rows = await getDb().select({ documentId: knowledgeFavorites.documentId }).from(knowledgeFavorites)
    .innerJoin(documents, eq(documents.id, knowledgeFavorites.documentId))
    .where(and(eq(knowledgeFavorites.userId, userId), eq(documents.userId, userId), isNull(documents.deletedAt)));
  return rows.map((row) => row.documentId);
}

export async function setKnowledgeFavorite(userId: string, documentId: string, favorite: boolean) {
  return getDb().transaction(async (tx) => {
    const [document] = await tx.select({ id: documents.id }).from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.userId, userId), isNull(documents.deletedAt))).for("share");
    if (!document) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");
    if (favorite) await tx.insert(knowledgeFavorites).values({ userId, documentId }).onConflictDoNothing();
    else await tx.delete(knowledgeFavorites).where(and(eq(knowledgeFavorites.userId, userId), eq(knowledgeFavorites.documentId, documentId)));
  });
}

export async function importKnowledgeFavorites(userId: string, ids: string[]) {
  if (!ids.length) return;
  // Legacy browser state can contain another account's IDs. Only owned rows are imported.
  await getDb().transaction(async (tx) => {
    const owned = await tx.select({ documentId: documents.id }).from(documents)
      .where(and(eq(documents.userId, userId), inArray(documents.id, [...new Set(ids)]), isNull(documents.deletedAt))).for("share");
    if (owned.length) await tx.insert(knowledgeFavorites).values(owned.map((row) => ({ userId, ...row }))).onConflictDoNothing();
  });
}
