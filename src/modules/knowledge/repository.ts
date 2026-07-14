import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collections, collectionRecords, documents, games, notionImports } from "@/db/schema";
import type { NotionPreview } from "@/modules/knowledge/notion";

export async function listKnowledge(userId: string) {
  const [gameRows, documentRows, collectionRows] = await Promise.all([
    getDb().select().from(games).where(and(eq(games.userId, userId), isNull(games.archivedAt))).orderBy(asc(games.name)),
    getDb().select().from(documents).where(and(eq(documents.userId, userId), isNull(documents.deletedAt))).orderBy(asc(documents.title)),
    getDb().select().from(collections).where(eq(collections.userId, userId)).orderBy(asc(collections.name)),
  ]);
  return { games: gameRows, documents: documentRows, collections: collectionRows };
}

export async function createNotionPreview(userId: string, preview: NotionPreview) {
  const [record] = await getDb()
    .insert(notionImports)
    .values({
      userId,
      sourcePageId: preview.sourcePageId,
      sourceUrl: preview.sourceUrl,
      title: preview.title,
      status: "preview",
      preview: preview as unknown as Record<string, unknown>,
    })
    .returning();
  return record;
}

export async function getNotionImport(userId: string, importId: string) {
  const [record] = await getDb()
    .select()
    .from(notionImports)
    .where(and(eq(notionImports.userId, userId), eq(notionImports.id, importId)))
    .limit(1);
  return record;
}

export async function claimNotionImport(userId: string, importId: string) {
  const [record] = await getDb()
    .update(notionImports)
    .set({ status: "confirmed", confirmedAt: new Date(), error: null, updatedAt: new Date() })
    .where(
      and(
        eq(notionImports.userId, userId),
        eq(notionImports.id, importId),
        eq(notionImports.status, "preview"),
      ),
    )
    .returning();
  return record;
}

export async function failNotionImport(userId: string, importId: string) {
  await getDb()
    .update(notionImports)
    .set({ status: "failed", error: "Import failed.", completedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(notionImports.userId, userId), eq(notionImports.id, importId)));
}

export async function findGame(userId: string, gameId: string) {
  const [game] = await getDb()
    .select()
    .from(games)
    .where(and(eq(games.userId, userId), eq(games.id, gameId)))
    .limit(1);
  return game;
}

export async function commitNotionImport(
  userId: string,
  importId: string,
  gameId: string,
  preview: NotionPreview,
  body: Record<string, unknown>,
  assetIds: string[],
) {
  const slug = `${preview.title.toLowerCase().replace(/[^a-z0-9가-힣]+/g, "-").replace(/^-|-$/g, "") || "notion"}-${preview.sourcePageId.slice(0, 8)}`;
  return getDb().transaction(async (tx) => {
    const [document] = await tx
      .insert(documents)
      .values({
        userId,
        gameId,
        title: preview.title,
        slug,
        status: "published",
        body,
        plainText: preview.plainText,
        sourceUrl: preview.sourceUrl,
        sourceType: "notion",
        sourceUpdatedAt: preview.sourceUpdatedAt ? new Date(preview.sourceUpdatedAt) : null,
      })
      .onConflictDoUpdate({
        target: [documents.userId, documents.slug],
        set: {
          title: preview.title,
          body,
          plainText: preview.plainText,
          sourceUpdatedAt: preview.sourceUpdatedAt ? new Date(preview.sourceUpdatedAt) : null,
          updatedAt: new Date(),
        },
      })
      .returning();

    const collectionIds: string[] = [];
    for (const source of preview.collections) {
      const [existing] = await tx
        .select()
        .from(collections)
        .where(and(eq(collections.userId, userId), eq(collections.gameId, gameId), eq(collections.name, source.name)))
        .limit(1);
      const [collection] = existing
        ? await tx
            .update(collections)
            .set({ schema: { ...source.schema, notionSourceId: source.sourceId }, updatedAt: new Date() })
            .where(eq(collections.id, existing.id))
            .returning()
        : await tx
            .insert(collections)
            .values({
              userId,
              gameId,
              name: source.name,
              schema: { ...source.schema, notionSourceId: source.sourceId },
            })
            .returning();
      await tx.delete(collectionRecords).where(eq(collectionRecords.collectionId, collection.id));
      if (source.records.length > 0) {
        await tx.insert(collectionRecords).values(
          source.records.map((record, position) => ({
            userId,
            collectionId: collection.id,
            title: record.title,
            values: record.values,
            position,
            sourceId: record.sourceId,
          })),
        );
      }
      collectionIds.push(collection.id);
    }

    const result = { documentId: document.id, collectionIds, assetIds };
    await tx
      .update(notionImports)
      .set({
        status: "completed",
        result,
        confirmedAt: new Date(),
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(notionImports.id, importId),
          eq(notionImports.userId, userId),
          eq(notionImports.status, "confirmed"),
        ),
      );
    return result;
  });
}
