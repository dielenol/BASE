import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collections, collectionRecords, documents, games } from "@/db/schema";
import {
  EMPTY_KNOWLEDGE_BODY,
  collectionToTableBody,
  extractKnowledgePlainText,
} from "@/modules/knowledge/domain";

export async function migrateKnowledgePages({
  apply,
  userId,
}: {
  apply: boolean;
  userId?: string;
}) {
  const db = getDb();
  const [gameRows, documentRows, collectionRows, recordRows] = await Promise.all([
    db
      .select()
      .from(games)
      .where(and(isNull(games.archivedAt), userId ? eq(games.userId, userId) : undefined))
      .orderBy(asc(games.createdAt)),
    db
      .select()
      .from(documents)
      .where(userId ? eq(documents.userId, userId) : undefined)
      .orderBy(asc(documents.createdAt)),
    db
      .select()
      .from(collections)
      .where(userId ? eq(collections.userId, userId) : undefined)
      .orderBy(asc(collections.createdAt)),
    db
      .select()
      .from(collectionRecords)
      .where(userId ? eq(collectionRecords.userId, userId) : undefined)
      .orderBy(asc(collectionRecords.position)),
  ]);

  const documentIds = new Set(documentRows.map((document) => document.id));
  const gamesWithoutHome = gameRows.filter(
    (game) => !documentRows.some((document) => document.gameId === game.id && document.isHome),
  );
  const collectionsToConvert = collectionRows.filter((collection) => {
    if (collection.schema.kind === "game-workspace") return false;
    const migratedDocumentId = collection.schema.migratedDocumentId;
    return typeof migratedDocumentId !== "string" || !documentIds.has(migratedDocumentId);
  });
  const summary = {
    mode: apply ? "apply" as const : "dry-run" as const,
    games: gameRows.length,
    gamesWithoutHome: gamesWithoutHome.length,
    collections: collectionRows.length,
    collectionsToConvert: collectionsToConvert.length,
    recordsToConvert: collectionsToConvert.reduce(
      (sum, collection) =>
        sum + recordRows.filter((record) => record.collectionId === collection.id).length,
      0,
    ),
  };
  if (!apply) return summary;

  await db.transaction(async (tx) => {
    const homeByGameId = new Map(
      documentRows
        .filter((document) => document.gameId && document.isHome)
        .map((document) => [document.gameId!, document.id]),
    );
    for (const game of gamesWithoutHome) {
      const [home] = await tx
        .insert(documents)
        .values({
          userId: game.userId,
          gameId: game.id,
          title: game.name,
          slug: uniqueDocumentSlug(game.name),
          icon: game.icon,
          iconAssetId: game.iconAssetId,
          coverAssetId: game.coverAssetId,
          isHome: true,
          status: "published",
          body: EMPTY_KNOWLEDGE_BODY,
          plainText: "",
          position: 0,
        })
        .onConflictDoNothing()
        .returning({ id: documents.id });
      if (home) homeByGameId.set(game.id, home.id);
      else {
        const [existing] = await tx
          .select({ id: documents.id })
          .from(documents)
          .where(
            and(
              eq(documents.userId, game.userId),
              eq(documents.gameId, game.id),
              eq(documents.isHome, true),
            ),
          )
          .limit(1);
        if (existing) homeByGameId.set(game.id, existing.id);
      }
    }

    for (const collection of collectionsToConvert) {
      const records = recordRows.filter((record) => record.collectionId === collection.id);
      const body = collectionToTableBody(collection.schema, records);
      const parentId = collection.gameId ? (homeByGameId.get(collection.gameId) ?? null) : null;
      const [{ nextPosition }] = await tx
        .select({ nextPosition: sql<number>`coalesce(max(${documents.position}), -1) + 1` })
        .from(documents)
        .where(
          and(
            eq(documents.userId, collection.userId),
            collection.gameId ? eq(documents.gameId, collection.gameId) : isNull(documents.gameId),
            parentId ? eq(documents.parentId, parentId) : isNull(documents.parentId),
          ),
        );
      const [document] = await tx
        .insert(documents)
        .values({
          userId: collection.userId,
          gameId: collection.gameId,
          parentId,
          title: collection.name,
          slug: uniqueDocumentSlug(collection.name),
          position: Number(nextPosition),
          status: "published",
          body,
          plainText: extractKnowledgePlainText(body),
          sourceType: "legacy_collection",
        })
        .returning({ id: documents.id });
      await tx
        .update(collections)
        .set({
          schema: { ...collection.schema, migratedDocumentId: document.id },
          updatedAt: new Date(),
        })
        .where(and(eq(collections.id, collection.id), eq(collections.userId, collection.userId)));
    }
  });
  return summary;
}

function uniqueDocumentSlug(title: string) {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-|-$/g, "") || "page";
  return `${base}-${randomUUID().slice(0, 8)}`;
}
