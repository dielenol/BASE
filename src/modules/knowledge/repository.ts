import "server-only";

import { and, asc, desc, eq, ilike, inArray, isNull, like, or, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { collections, collectionRecords, documents, games, notionImports } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import type { NotionPreview } from "@/modules/knowledge/notion";

export type NotionChangeSummary = {
  document: "create" | "update" | "unchanged";
  collections: { create: number; update: number; delete: number; unchanged: number };
  records: { create: number; update: number; delete: number; unchanged: number };
};

export async function listKnowledge(
  userId: string,
  filters: { query?: string; gameId?: string; type?: "all" | "documents" | "collections" } = {},
) {
  const gameRows = await getDb()
    .select()
    .from(games)
    .where(and(eq(games.userId, userId), isNull(games.archivedAt)))
    .orderBy(asc(games.name));
  const activeGameIds = gameRows.map((game) => game.id);
  const selectedGameIds = filters.gameId
    ? activeGameIds.filter((id) => id === filters.gameId)
    : activeGameIds;
  const query = filters.query?.trim();
  const queryPattern = query ? `%${query}%` : undefined;
  if (selectedGameIds.length === 0) {
    return { games: gameRows, documents: [], collections: [] };
  }
  const [documentRows, collectionRows] = await Promise.all([
    filters.type === "collections"
      ? Promise.resolve([])
      : getDb()
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.userId, userId),
              isNull(documents.deletedAt),
              inArray(documents.gameId, selectedGameIds),
              queryPattern
                ? or(ilike(documents.title, queryPattern), ilike(documents.plainText, queryPattern))
                : undefined,
            ),
          )
          .orderBy(asc(documents.title)),
    filters.type === "documents"
      ? Promise.resolve([])
      : getDb()
          .select()
          .from(collections)
          .where(
            and(
              eq(collections.userId, userId),
              inArray(collections.gameId, selectedGameIds),
              queryPattern
                ? sql<boolean>`(${collections.name} ilike ${queryPattern} or exists (
                    select 1 from ${collectionRecords}
                    where ${collectionRecords.collectionId} = ${collections.id}
                      and (${collectionRecords.title} ilike ${queryPattern} or ${collectionRecords.values}::text ilike ${queryPattern})
                  ))`
                : undefined,
            ),
          )
          .orderBy(asc(collections.name)),
  ]);
  return { games: gameRows, documents: documentRows, collections: collectionRows };
}

export async function getKnowledgeGame(userId: string, gameId: string) {
  const [game] = await getDb()
    .select()
    .from(games)
    .where(and(eq(games.userId, userId), eq(games.id, gameId), isNull(games.archivedAt)))
    .limit(1);
  return game;
}

export async function getKnowledgeDocument(userId: string, documentId: string) {
  const [document] = await getDb()
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.id, documentId),
        isNull(documents.deletedAt),
      ),
    )
    .limit(1);
  return document;
}

export async function getKnowledgeCollection(
  userId: string,
  collectionId: string,
  options: { query?: string; sort?: string; order?: "asc" | "desc" } = {},
) {
  const [collection] = await getDb()
    .select()
    .from(collections)
    .where(and(eq(collections.userId, userId), eq(collections.id, collectionId)))
    .limit(1);
  if (!collection) return undefined;
  const query = options.query?.trim();
  const records = await getDb()
    .select()
    .from(collectionRecords)
    .where(
      and(
        eq(collectionRecords.userId, userId),
        eq(collectionRecords.collectionId, collection.id),
        query
          ? or(
              ilike(collectionRecords.title, `%${query}%`),
              sql<boolean>`${collectionRecords.values}::text ilike ${`%${query}%`}`,
            )
          : undefined,
      ),
    )
    .orderBy(asc(collectionRecords.position));
  const direction = options.order === "desc" ? -1 : 1;
  const sort = options.sort ?? "position";
  if (sort !== "position") {
    records.sort((left, right) => {
      const leftValue = sort === "title" ? left.title : left.values[sort];
      const rightValue = sort === "title" ? right.title : right.values[sort];
      return String(leftValue ?? "").localeCompare(String(rightValue ?? ""), "ko") * direction;
    });
  } else if (direction === -1) {
    records.reverse();
  }
  return { collection, records };
}

export function listNotionImports(userId: string, limit = 10) {
  return getDb()
    .select()
    .from(notionImports)
    .where(eq(notionImports.userId, userId))
    .orderBy(desc(notionImports.createdAt))
    .limit(limit);
}

export async function createGame(
  userId: string,
  input: { name: string; description?: string | null },
) {
  const baseSlug = slugify(input.name) || "game";
  const existing = await getDb()
    .select({ slug: games.slug })
    .from(games)
    .where(and(eq(games.userId, userId), like(games.slug, `${baseSlug}%`)));
  const used = new Set(existing.map((game) => game.slug));
  let slug = baseSlug;
  let suffix = 2;
  while (used.has(slug)) slug = `${baseSlug}-${suffix++}`;
  const [game] = await getDb()
    .insert(games)
    .values({ userId, name: input.name, description: input.description ?? null, slug })
    .returning();
  return game;
}

export async function updateGame(
  userId: string,
  gameId: string,
  input: { name?: string; description?: string | null; archived?: boolean },
) {
  const [game] = await getDb()
    .update(games)
    .set({
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(games.userId, userId), eq(games.id, gameId)))
    .returning();
  if (!game) throw new PublicHttpError(404, "GAME_NOT_FOUND", "게임을 찾을 수 없습니다.");
  return game;
}

export function archiveGame(userId: string, gameId: string) {
  return updateGame(userId, gameId, { archived: true });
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
    .where(and(eq(games.userId, userId), eq(games.id, gameId), isNull(games.archivedAt)))
    .limit(1);
  return game;
}

export async function getNotionChangeSummary(
  userId: string,
  gameId: string,
  preview: NotionPreview,
): Promise<NotionChangeSummary> {
  const sourcePrefix = preview.sourcePageId.slice(0, 8);
  const [existingDocument] = await getDb()
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.sourceType, "notion"),
        or(eq(documents.sourceUrl, preview.sourceUrl), like(documents.slug, `%-${sourcePrefix}`)),
      ),
    )
    .limit(1);
  const document = !existingDocument
    ? "create"
    : existingDocument.plainText === preview.plainText &&
        existingDocument.title === preview.title &&
        existingDocument.gameId === gameId
      ? "unchanged"
      : "update";
  const existingCollections = await getDb()
    .select()
    .from(collections)
    .where(and(eq(collections.userId, userId), eq(collections.gameId, gameId)));
  const managedCollections = existingCollections.filter(
    (collection) => collection.schema.notionPageId === preview.sourcePageId,
  );
  const summary: NotionChangeSummary = {
    document,
    collections: { create: 0, update: 0, delete: 0, unchanged: 0 },
    records: { create: 0, update: 0, delete: 0, unchanged: 0 },
  };
  const incomingSourceIds = new Set(preview.collections.map((collection) => collection.sourceId));
  const removedCollections = managedCollections.filter(
    (collection) => !incomingSourceIds.has(String(collection.schema.notionSourceId ?? "")),
  );
  summary.collections.delete = removedCollections.length;
  for (const collection of removedCollections) {
    summary.records.delete += (
      await getDb()
        .select({ id: collectionRecords.id })
        .from(collectionRecords)
        .where(eq(collectionRecords.collectionId, collection.id))
    ).length;
  }

  for (const source of preview.collections) {
    const existing = existingCollections.find(
      (collection) => collection.schema.notionSourceId === source.sourceId,
    );
    if (!existing) {
      summary.collections.create += 1;
      summary.records.create += source.records.length;
      continue;
    }
    const existingSchema = Object.fromEntries(
      Object.entries(existing.schema).filter(([key]) => !key.startsWith("notion")),
    );
    if (existing.name === source.name && sameValue(existingSchema, source.schema)) {
      summary.collections.unchanged += 1;
    } else {
      summary.collections.update += 1;
    }
    const records = await getDb()
      .select()
      .from(collectionRecords)
      .where(and(eq(collectionRecords.userId, userId), eq(collectionRecords.collectionId, existing.id)));
    const incomingRecordIds = new Set(source.records.map((record) => record.sourceId));
    summary.records.delete += records.filter(
      (record) => !record.sourceId || !incomingRecordIds.has(record.sourceId),
    ).length;
    for (const record of source.records) {
      const current = records.find((item) => item.sourceId === record.sourceId);
      if (!current) summary.records.create += 1;
      else if (current.title === record.title && sameValue(current.values, record.values)) {
        summary.records.unchanged += 1;
      } else summary.records.update += 1;
    }
  }
  return summary;
}

export async function commitNotionImport(
  userId: string,
  importId: string,
  gameId: string,
  preview: NotionPreview,
  body: Record<string, unknown>,
  assetIds: string[],
) {
  const sourcePrefix = preview.sourcePageId.slice(0, 8);
  const slug = `${slugify(preview.title) || "notion"}-${sourcePrefix}`;
  return getDb().transaction(async (tx) => {
    const [existingDocument] = await tx
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.userId, userId),
          eq(documents.sourceType, "notion"),
          or(eq(documents.sourceUrl, preview.sourceUrl), like(documents.slug, `%-${sourcePrefix}`)),
        ),
      )
      .limit(1);
    const documentValues = {
      gameId,
      title: preview.title,
      status: "published" as const,
      body,
      plainText: preview.plainText,
      sourceUrl: preview.sourceUrl,
      sourceType: "notion",
      sourceUpdatedAt: preview.sourceUpdatedAt ? new Date(preview.sourceUpdatedAt) : null,
      deletedAt: null,
      updatedAt: new Date(),
    };
    const [document] = existingDocument
      ? await tx
          .update(documents)
          .set(documentValues)
          .where(and(eq(documents.id, existingDocument.id), eq(documents.userId, userId)))
          .returning()
      : await tx
          .insert(documents)
          .values({ userId, slug, ...documentValues })
          .returning();

    const managedCollections = await tx
      .select()
      .from(collections)
      .where(
        and(
          eq(collections.userId, userId),
          eq(collections.gameId, gameId),
          sql<boolean>`${collections.schema}->>'notionPageId' = ${preview.sourcePageId}`,
        ),
      );
    const incomingCollectionIds = new Set(preview.collections.map((source) => source.sourceId));
    for (const collection of managedCollections) {
      if (!incomingCollectionIds.has(String(collection.schema.notionSourceId ?? ""))) {
        await tx.delete(collections).where(eq(collections.id, collection.id));
      }
    }

    const collectionIds: string[] = [];
    for (const source of preview.collections) {
      const [existing] = await tx
        .select()
        .from(collections)
        .where(
          and(
            eq(collections.userId, userId),
            eq(collections.gameId, gameId),
            sql<boolean>`${collections.schema}->>'notionSourceId' = ${source.sourceId}`,
          ),
        )
        .limit(1);
      const schema = {
        ...source.schema,
        notionSourceId: source.sourceId,
        notionPageId: preview.sourcePageId,
      };
      const [collection] = existing
        ? await tx
            .update(collections)
            .set({ name: source.name, schema, updatedAt: new Date() })
            .where(eq(collections.id, existing.id))
            .returning()
        : await tx
            .insert(collections)
            .values({
              userId,
              gameId,
              name: source.name,
              schema,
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

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-|-$/g, "");
}

function sameValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}
