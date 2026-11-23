import "server-only";

import { randomUUID } from "node:crypto";

import { and, asc, count, desc, eq, exists, ilike, inArray, isNotNull, isNull, max, or, sql } from "drizzle-orm";
import { cache } from "react";

import { getDb } from "@/db/client";
import { blobAssets, collections, collectionRecords, documents, games } from "@/db/schema";
import { decodeKnowledgeCursor, encodeKnowledgeCursor } from "@/modules/knowledge/schemas";
import { searchPattern } from "@/modules/search/types";
import { PublicHttpError } from "@/lib/errors";
import {
  EMPTY_KNOWLEDGE_BODY,
  MAX_DOCUMENT_DEPTH,
  extractKnowledgePlainText,
  normalizeKnowledgeBody,
  type KnowledgePageBodyV1,
} from "@/modules/knowledge/domain";

type KnowledgeTransaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

type CreateDocumentInput = {
  gameId?: string | null;
  parentId?: string | null;
  title: string;
  icon?: string | null;
  iconAssetId?: string | null;
  coverAssetId?: string | null;
  coverPosition?: number;
  body?: unknown;
};

type UpdateDocumentInput = {
  title?: string;
  icon?: string | null;
  iconAssetId?: string | null;
  coverAssetId?: string | null;
  coverPosition?: number;
  body?: unknown;
  baseUpdatedAt?: string;
  restore?: boolean;
};

export async function listKnowledge(
  userId: string,
  filters: {
    query?: string;
    gameId?: string;
    scope?: "all" | "general" | "games";
    trash?: boolean;
  } = {},
  options: { plainText?: "full" | "preview"; pageSize?: number; cursor?: string } = {},
) {
  const query = filters.query?.trim();
  const queryPattern = query ? searchPattern(query) : undefined;
  const cursor = options.cursor ? decodeKnowledgeCursor(options.cursor) : undefined;
  const pageSize = options.pageSize ? Math.min(100, Math.max(1, options.pageSize)) : undefined;
  const trashCondition = filters.trash ? isNotNull(documents.deletedAt) : isNull(documents.deletedAt);
  const scopeCondition =
    filters.scope === "general"
      ? isNull(documents.gameId)
      : filters.scope === "games"
        ? isNotNull(documents.gameId)
        : undefined;

  const [gameRows, documentRows] = await Promise.all([
    getDb()
      .select()
      .from(games)
      .where(and(eq(games.userId, userId), isNull(games.archivedAt)))
      .orderBy(asc(games.name)),
    getDb()
      .select({
        id: documents.id,
        gameId: documents.gameId,
        parentId: documents.parentId,
        title: documents.title,
        icon: documents.icon,
        iconAssetId: documents.iconAssetId,
        coverAssetId: documents.coverAssetId,
        coverPosition: documents.coverPosition,
        isHome: documents.isHome,
        position: documents.position,
        plainText: options.plainText === "preview"
          ? sql<string>`left(${documents.plainText}, 280)`
          : documents.plainText,
        deletedAt: documents.deletedAt,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
        cursorUpdatedAt: sql<string>`to_char(${documents.updatedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(documents)
      .where(
        and(
          eq(documents.userId, userId),
          trashCondition,
          cursor ? or(sql`${documents.updatedAt} < ${cursor.updatedAt}::timestamptz`, and(sql`${documents.updatedAt} = ${cursor.updatedAt}::timestamptz`, gtDocumentId(cursor.id))) : undefined,
          filters.gameId ? eq(documents.gameId, filters.gameId) : undefined,
          scopeCondition,
          or(
            isNull(documents.gameId),
            exists(getDb()
              .select({ id: games.id })
              .from(games)
              .where(and(
                eq(games.id, documents.gameId),
                eq(games.userId, userId),
                isNull(games.archivedAt),
              ))),
          ),
          queryPattern
            ? or(ilike(documents.title, queryPattern), ilike(documents.plainText, queryPattern))
            : undefined,
        ),
      )
      .orderBy(desc(documents.updatedAt), asc(documents.id))
      .limit(pageSize ? pageSize + 1 : 2_147_483_647),
  ]);

  const gameById = new Map(gameRows.map((game) => [game.id, game]));
  return {
    games: gameRows,
    nextCursor: pageSize && documentRows.length > pageSize ? encodeKnowledgeCursor({ id: documentRows[pageSize - 1].id, updatedAt: documentRows[pageSize - 1].cursorUpdatedAt }) : null,
    documents: (pageSize ? documentRows.slice(0, pageSize) : documentRows).map(({ cursorUpdatedAt, ...document }) => {
      void cursorUpdatedAt;
      return { ...document, game: document.gameId ? gameById.get(document.gameId) ?? null : null };
    }),
  };
}

function gtDocumentId(id: string) { return sql`${documents.id} > ${id}::uuid`; }

export function listNavigationGames(userId: string) {
  return getDb()
    .select({ id: games.id, name: games.name })
    .from(games)
    .where(and(eq(games.userId, userId), isNull(games.archivedAt)))
    .orderBy(asc(games.name));
}

export async function listGamesWithStats(userId: string) {
  const [gameRows, documentRows] = await Promise.all([
    getDb()
      .select()
      .from(games)
      .where(and(eq(games.userId, userId), isNull(games.archivedAt)))
      .orderBy(asc(games.name)),
    getDb().select({
      gameId: documents.gameId,
      pageCount: count(),
      homeDocumentId: sql<string | null>`min(case when ${documents.isHome} then ${documents.id}::text end)`,
      lastModifiedAt: max(documents.updatedAt),
    }).from(documents).where(and(eq(documents.userId, userId), isNull(documents.deletedAt)))
      .groupBy(documents.gameId),
  ]);

  const statsByGame = new Map(documentRows.map((row) => [row.gameId, row]));
  return Promise.all(gameRows.map(async (game) => {
    const stats = statsByGame.get(game.id);
    const repairedHome = stats?.homeDocumentId ? undefined : await ensureGameHomeDocument(userId, game);
    const latest = stats?.lastModifiedAt ? new Date(stats.lastModifiedAt) : game.updatedAt;
    return { ...game,
      homeDocumentId: stats?.homeDocumentId ?? repairedHome!.id,
      pageCount: Number(stats?.pageCount ?? 0) + (repairedHome ? 1 : 0),
      lastModifiedAt: new Date(Math.max(game.updatedAt.getTime(), latest.getTime(), repairedHome?.updatedAt.getTime() ?? 0)),
    };
  }));
}

export function listArchivedGames(userId: string) {
  return getDb()
    .select({
      id: games.id,
      name: games.name,
      icon: games.icon,
      iconAssetId: games.iconAssetId,
      description: games.description,
      archivedAt: games.archivedAt,
    })
    .from(games)
    .where(and(eq(games.userId, userId), isNotNull(games.archivedAt)))
    .orderBy(desc(games.archivedAt), asc(games.name));
}

export async function getKnowledgeGame(userId: string, gameId: string) {
  const [game] = await getDb()
    .select()
    .from(games)
    .where(and(eq(games.userId, userId), eq(games.id, gameId), isNull(games.archivedAt)))
    .limit(1);
  return game;
}

export async function getGameHomeDocument(userId: string, gameId: string) {
  const game = await getKnowledgeGame(userId, gameId);
  if (!game) return undefined;
  return ensureGameHomeDocument(userId, game);
}

export async function getKnowledgeDocument(
  userId: string,
  documentId: string,
  options: { includeDeleted?: boolean } = {},
) {
  const [document] = await getDb()
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.id, documentId),
        options.includeDeleted ? undefined : isNull(documents.deletedAt),
      ),
    )
    .limit(1);
  if (!document) return undefined;
  return { ...document, body: normalizeKnowledgeBody(document.body) };
}

// Metadata and the page share this read within one render request. React.cache
// does not retain a user's workspace across requests or document mutations.
export const getDocumentWorkspace = cache(async (userId: string, documentId: string) => {
  const document = await getKnowledgeDocument(userId, documentId);
  if (!document) return undefined;
  const [game, tree] = await Promise.all([
    document.gameId ? getKnowledgeGame(userId, document.gameId) : Promise.resolve(undefined),
    listDocumentTree(userId, document.gameId),
  ]);
  if (document.gameId && !game) return undefined;
  const breadcrumbs = buildBreadcrumbs(document, tree);
  return { document, game: game ?? null, tree, breadcrumbs };
});

export function listDocumentTree(userId: string, gameId: string | null, includeDeleted = false) {
  return getDb()
    .select({
      id: documents.id,
      gameId: documents.gameId,
      parentId: documents.parentId,
      title: documents.title,
      icon: documents.icon,
      iconAssetId: documents.iconAssetId,
      isHome: documents.isHome,
      position: documents.position,
      deletedAt: documents.deletedAt,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        gameId ? eq(documents.gameId, gameId) : isNull(documents.gameId),
        includeDeleted ? undefined : isNull(documents.deletedAt),
      ),
    )
    .orderBy(asc(documents.position), asc(documents.createdAt));
}

export async function createGame(
  userId: string,
  input: {
    name: string;
    icon?: string | null;
    iconAssetId?: string | null;
    description?: string | null;
    coverAssetId?: string | null;
    coverPosition?: number;
  },
) {
  await Promise.all([
    assertOwnedIconAsset(userId, input.iconAssetId),
    assertOwnedAsset(userId, input.coverAssetId),
  ]);
  const slug = await uniqueGameSlug(userId, input.name);
  return getDb().transaction(async (tx) => {
    const [game] = await tx
      .insert(games)
      .values({
        userId,
        name: input.name,
        slug,
        icon: input.icon ?? null,
        iconAssetId: input.iconAssetId ?? null,
        description: input.description ?? null,
        coverAssetId: input.coverAssetId ?? null,
        coverPosition: input.coverPosition ?? 50,
      })
      .returning();
    const [home] = await tx
      .insert(documents)
      .values({
        userId,
        gameId: game.id,
        title: game.name,
        slug: documentSlug(game.name),
        icon: game.icon,
        iconAssetId: game.iconAssetId,
        coverAssetId: game.coverAssetId,
        coverPosition: game.coverPosition,
        isHome: true,
        status: "published",
        body: EMPTY_KNOWLEDGE_BODY,
        plainText: "",
        position: 0,
      })
      .returning();
    return { ...game, homeDocumentId: home.id };
  });
}

export async function updateGame(
  userId: string,
  gameId: string,
  input: {
    name?: string;
    icon?: string | null;
    iconAssetId?: string | null;
    description?: string | null;
    coverAssetId?: string | null;
    coverPosition?: number;
    archived?: boolean;
  },
) {
  const iconAssetId =
    input.iconAssetId !== undefined
      ? input.iconAssetId
      : input.icon !== undefined
        ? null
        : undefined;
  await Promise.all([
    assertOwnedIconAsset(userId, iconAssetId),
    assertOwnedAsset(userId, input.coverAssetId),
  ]);
  return getDb().transaction(async (tx) => {
    const [game] = await tx
      .update(games)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(iconAssetId !== undefined ? { iconAssetId } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.coverAssetId !== undefined ? { coverAssetId: input.coverAssetId } : {}),
        ...(input.coverPosition !== undefined ? { coverPosition: input.coverPosition } : {}),
        ...(input.archived !== undefined ? { archivedAt: input.archived ? new Date() : null } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(games.userId, userId), eq(games.id, gameId)))
      .returning();
    if (!game) throw new PublicHttpError(404, "GAME_NOT_FOUND", "게임을 찾을 수 없습니다.");

    if (
      input.name !== undefined ||
      input.icon !== undefined ||
      iconAssetId !== undefined ||
      input.coverAssetId !== undefined ||
      input.coverPosition !== undefined
    ) {
      await tx
        .update(documents)
        .set({
          ...(input.name !== undefined ? { title: input.name } : {}),
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
          ...(iconAssetId !== undefined ? { iconAssetId } : {}),
          ...(input.coverAssetId !== undefined ? { coverAssetId: input.coverAssetId } : {}),
          ...(input.coverPosition !== undefined ? { coverPosition: input.coverPosition } : {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(documents.userId, userId),
            eq(documents.gameId, gameId),
            eq(documents.isHome, true),
          ),
        );
    }
    return game;
  });
}

export function archiveGame(userId: string, gameId: string) {
  return updateGame(userId, gameId, { archived: true });
}

export function restoreGame(userId: string, gameId: string) {
  return updateGame(userId, gameId, { archived: false });
}

export async function createDocument(userId: string, input: CreateDocumentInput, transaction?: KnowledgeTransaction) {
  const database = transaction ?? getDb();
  await Promise.all([
    assertOwnedIconAsset(userId, input.iconAssetId),
    assertOwnedAsset(userId, input.coverAssetId),
  ]);
  const body = normalizeBodyOrThrow(input.body ?? EMPTY_KNOWLEDGE_BODY);
  const gameId = input.gameId ?? null;
  const parentId = input.parentId ?? null;
  await validateParent(userId, { gameId, parentId });
  if (gameId) {
    const game = await getKnowledgeGame(userId, gameId);
    if (!game) throw new PublicHttpError(404, "GAME_NOT_FOUND", "게임을 찾을 수 없습니다.");
  }

  const [{ nextPosition }] = await database
    .select({ nextPosition: sql<number>`coalesce(max(${documents.position}), -1) + 1` })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        gameId ? eq(documents.gameId, gameId) : isNull(documents.gameId),
        parentId ? eq(documents.parentId, parentId) : isNull(documents.parentId),
        isNull(documents.deletedAt),
      ),
    );
  const [document] = await database
    .insert(documents)
    .values({
      userId,
      gameId,
      parentId,
      title: input.title,
      slug: documentSlug(input.title),
      position: Number(nextPosition),
      icon: input.icon ?? null,
      iconAssetId: input.iconAssetId ?? null,
      coverAssetId: input.coverAssetId ?? null,
      coverPosition: input.coverPosition ?? 50,
      body,
      plainText: extractKnowledgePlainText(body),
      status: "published",
    })
    .returning();
  return { ...document, body };
}

export async function duplicateDocument(userId: string, documentId: string) {
  const current = await getKnowledgeDocument(userId, documentId);
  if (!current) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");
  if (current.isHome) {
    throw new PublicHttpError(409, "HOME_DOCUMENT_REQUIRED", "게임 메인 페이지는 복제할 수 없습니다.");
  }
  const suffix = " 복사본";
  const title = `${current.title.slice(0, 200 - suffix.length)}${suffix}`;
  return createDocument(userId, {
    gameId: current.gameId,
    parentId: current.parentId,
    title,
    icon: current.icon,
    iconAssetId: current.iconAssetId,
    coverAssetId: current.coverAssetId,
    coverPosition: current.coverPosition,
    body: current.body,
  });
}

export async function updateDocument(
  userId: string,
  documentId: string,
  input: UpdateDocumentInput,
  transaction?: KnowledgeTransaction,
) {
  const current = await getKnowledgeDocument(userId, documentId, { includeDeleted: true });
  if (!current) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");

  if (input.restore) return restoreDocument(userId, documentId);
  const iconAssetId =
    input.iconAssetId !== undefined
      ? input.iconAssetId
      : input.icon !== undefined
        ? null
        : undefined;
  await Promise.all([
    assertOwnedIconAsset(userId, iconAssetId),
    assertOwnedAsset(userId, input.coverAssetId),
  ]);
  if (!input.baseUpdatedAt) {
    throw new PublicHttpError(400, "BASE_UPDATED_AT_REQUIRED", "저장 기준 시각이 필요합니다.");
  }
  if (current.updatedAt.getTime() !== new Date(input.baseUpdatedAt).getTime()) {
    throw new PublicHttpError(409, "DOCUMENT_CONFLICT", "다른 곳에서 문서가 먼저 수정되었습니다.", {
      updatedAt: current.updatedAt.toISOString(),
    });
  }
  if (current.deletedAt) {
    throw new PublicHttpError(409, "DOCUMENT_DELETED", "휴지통의 문서는 편집할 수 없습니다.");
  }

  const body = input.body === undefined ? undefined : normalizeBodyOrThrow(input.body);
  const now = new Date();
  const apply = async (tx: KnowledgeTransaction) => {
    const [updated] = await tx
      .update(documents)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(iconAssetId !== undefined ? { iconAssetId } : {}),
        ...(input.coverAssetId !== undefined ? { coverAssetId: input.coverAssetId } : {}),
        ...(input.coverPosition !== undefined ? { coverPosition: input.coverPosition } : {}),
        ...(body !== undefined
          ? { body, plainText: extractKnowledgePlainText(body), sourceType: null, sourceUpdatedAt: null }
          : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(documents.userId, userId),
          eq(documents.id, documentId),
          sql`date_trunc('milliseconds', ${documents.updatedAt}) = ${current.updatedAt}`,
        ),
      )
      .returning();
    if (!updated) {
      throw new PublicHttpError(409, "DOCUMENT_CONFLICT", "다른 곳에서 문서가 먼저 수정되었습니다.");
    }

    if (current.isHome && current.gameId) {
      await tx
        .update(games)
        .set({
          ...(input.title !== undefined ? { name: input.title } : {}),
          ...(input.icon !== undefined ? { icon: input.icon } : {}),
          ...(iconAssetId !== undefined ? { iconAssetId } : {}),
          ...(input.coverAssetId !== undefined ? { coverAssetId: input.coverAssetId } : {}),
          ...(input.coverPosition !== undefined ? { coverPosition: input.coverPosition } : {}),
          updatedAt: now,
        })
        .where(and(eq(games.userId, userId), eq(games.id, current.gameId)));
    }
    return { ...updated, body: normalizeKnowledgeBody(updated.body) };
  };
  return transaction ? apply(transaction) : getDb().transaction(apply);
}

export async function deleteDocument(userId: string, documentId: string, transaction?: KnowledgeTransaction) {
  const database = transaction ?? getDb();
  const [current] = await database.select({ gameId: documents.gameId, isHome: documents.isHome })
    .from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.id, documentId), isNull(documents.deletedAt)));
  if (!current) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");
  if (current.isHome) {
    throw new PublicHttpError(409, "HOME_DOCUMENT_REQUIRED", "게임 메인 페이지는 삭제할 수 없습니다.");
  }
  const scoped = await listScopedDocuments(userId, current.gameId, false, transaction);
  const ids = collectSubtreeIds(scoped, documentId);
  const deletedAt = new Date();
  await database
    .update(documents)
    .set({ deletedAt, updatedAt: deletedAt })
    .where(and(eq(documents.userId, userId), inArray(documents.id, ids)));
  return { ids, deletedAt };
}

export async function restoreDocument(userId: string, documentId: string) {
  const current = await getKnowledgeDocument(userId, documentId, { includeDeleted: true });
  if (!current) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");
  if (!current.deletedAt) return current;
  const scoped = await listScopedDocuments(userId, current.gameId, true);
  const ids = collectSubtreeIds(scoped, documentId);
  const parent = current.parentId ? scoped.find((document) => document.id === current.parentId) : null;
  const now = new Date();
  await getDb().transaction(async (tx) => {
    await tx
      .update(documents)
      .set({ deletedAt: null, updatedAt: now })
      .where(and(eq(documents.userId, userId), inArray(documents.id, ids)));
    if (parent?.deletedAt) {
      await tx
        .update(documents)
        .set({ parentId: null })
        .where(and(eq(documents.userId, userId), eq(documents.id, documentId)));
    }
  });
  const restored = await getKnowledgeDocument(userId, documentId);
  if (!restored) throw new Error("복원한 문서를 다시 불러오지 못했습니다.");
  return restored;
}

export async function reorderDocument(
  userId: string,
  input: { documentId: string; parentId?: string | null; position: number },
) {
  const current = await getKnowledgeDocument(userId, input.documentId);
  if (!current) throw new PublicHttpError(404, "DOCUMENT_NOT_FOUND", "문서를 찾을 수 없습니다.");
  if (current.isHome) {
    throw new PublicHttpError(409, "HOME_DOCUMENT_REQUIRED", "게임 메인 페이지는 이동할 수 없습니다.");
  }
  const parentId = input.parentId ?? null;
  const scoped = await listScopedDocuments(userId, current.gameId);
  validateMove(scoped, current.id, parentId);

  const siblings = scoped
    .filter((document) => document.parentId === parentId && document.id !== current.id)
    .sort(compareDocumentPosition);
  siblings.splice(Math.min(input.position, siblings.length), 0, { ...current, parentId });

  await getDb().transaction(async (tx) => {
    for (const [position, sibling] of siblings.entries()) {
      await tx
        .update(documents)
        .set({ parentId, position })
        .where(and(eq(documents.userId, userId), eq(documents.id, sibling.id)));
    }
  });
  return getKnowledgeDocument(userId, current.id);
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

async function ensureGameHomeDocument(
  userId: string,
  game: Pick<
    typeof games.$inferSelect,
    "id" | "name" | "icon" | "iconAssetId" | "coverAssetId" | "coverPosition"
  >,
) {
  const [existing] = await getDb()
    .select({
      id: documents.id,
      gameId: documents.gameId,
      isHome: documents.isHome,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.gameId, game.id),
        eq(documents.isHome, true),
      ),
    )
    .limit(1);
  if (existing) return existing;

  await getDb()
    .insert(documents)
    .values({
      userId,
      gameId: game.id,
      title: game.name,
      slug: documentSlug(game.name),
      icon: game.icon,
      iconAssetId: game.iconAssetId,
      coverAssetId: game.coverAssetId,
      coverPosition: game.coverPosition,
      isHome: true,
      status: "published",
      body: EMPTY_KNOWLEDGE_BODY,
      plainText: "",
      position: 0,
    })
    .onConflictDoNothing();
  const [created] = await getDb()
    .select({
      id: documents.id,
      gameId: documents.gameId,
      isHome: documents.isHome,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.gameId, game.id),
        eq(documents.isHome, true),
      ),
    )
    .limit(1);
  if (!created) throw new Error("게임 메인 페이지를 만들지 못했습니다.");
  return created;
}

async function validateParent(
  userId: string,
  input: { gameId: string | null; parentId: string | null },
) {
  if (!input.parentId) return;
  const parent = await getKnowledgeDocument(userId, input.parentId);
  if (!parent) throw new PublicHttpError(404, "PARENT_NOT_FOUND", "상위 문서를 찾을 수 없습니다.");
  if (parent.gameId !== input.gameId) {
    throw new PublicHttpError(400, "PARENT_GAME_MISMATCH", "다른 게임의 문서 아래로 이동할 수 없습니다.");
  }
  const scoped = await listScopedDocuments(userId, input.gameId);
  const depth = getDocumentDepth(scoped, parent.id) + 1;
  if (depth > MAX_DOCUMENT_DEPTH) {
    throw new PublicHttpError(400, "DOCUMENT_DEPTH_EXCEEDED", "문서는 8단계까지만 중첩할 수 있습니다.");
  }
}

function validateMove(
  scoped: Array<DocumentTreeRow>,
  documentId: string,
  parentId: string | null,
) {
  if (!parentId) return;
  if (parentId === documentId) {
    throw new PublicHttpError(400, "DOCUMENT_CYCLE", "문서를 자기 자신 아래로 이동할 수 없습니다.");
  }
  const parent = scoped.find((document) => document.id === parentId);
  if (!parent) throw new PublicHttpError(404, "PARENT_NOT_FOUND", "상위 문서를 찾을 수 없습니다.");
  const subtreeIds = new Set(collectSubtreeIds(scoped, documentId));
  if (subtreeIds.has(parentId)) {
    throw new PublicHttpError(400, "DOCUMENT_CYCLE", "하위 문서 아래로 이동할 수 없습니다.");
  }
  const parentDepth = getDocumentDepth(scoped, parentId);
  const subtreeDepth = getSubtreeDepth(scoped, documentId);
  if (parentDepth + subtreeDepth > MAX_DOCUMENT_DEPTH) {
    throw new PublicHttpError(400, "DOCUMENT_DEPTH_EXCEEDED", "문서는 8단계까지만 중첩할 수 있습니다.");
  }
}

type DocumentTreeRow = {
  id: string;
  gameId: string | null;
  parentId: string | null;
  position: number;
  updatedAt: Date;
  deletedAt?: Date | null;
  [key: string]: unknown;
};

function listScopedDocuments(userId: string, gameId: string | null, includeDeleted = false, transaction?: KnowledgeTransaction) {
  return (transaction ?? getDb())
    .select({
      id: documents.id,
      gameId: documents.gameId,
      parentId: documents.parentId,
      position: documents.position,
      updatedAt: documents.updatedAt,
      deletedAt: documents.deletedAt,
    })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        gameId ? eq(documents.gameId, gameId) : isNull(documents.gameId),
        includeDeleted ? undefined : isNull(documents.deletedAt),
      ),
    );
}

export function collectSubtreeIds(scoped: Array<Pick<DocumentTreeRow, "id" | "parentId">>, rootId: string) {
  const ids: string[] = [];
  const queue = [rootId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (ids.includes(id)) continue;
    ids.push(id);
    queue.push(...scoped.filter((document) => document.parentId === id).map((document) => document.id));
  }
  return ids;
}

export function getDocumentDepth(
  scoped: Array<Pick<DocumentTreeRow, "id" | "parentId">>,
  documentId: string,
) {
  let depth = 1;
  let current = scoped.find((document) => document.id === documentId);
  const visited = new Set<string>();
  while (current?.parentId) {
    if (visited.has(current.id)) return Number.POSITIVE_INFINITY;
    visited.add(current.id);
    depth += 1;
    current = scoped.find((document) => document.id === current?.parentId);
  }
  return depth;
}

function getSubtreeDepth(scoped: Array<Pick<DocumentTreeRow, "id" | "parentId">>, rootId: string): number {
  const children = scoped.filter((document) => document.parentId === rootId);
  if (children.length === 0) return 1;
  return 1 + Math.max(...children.map((child) => getSubtreeDepth(scoped, child.id)));
}

function buildBreadcrumbs(
  current: {
    id: string;
    parentId: string | null;
    title: string;
    icon: string | null;
    iconAssetId: string | null;
  },
  scoped: Array<{
    id: string;
    parentId: string | null;
    title: string;
    icon: string | null;
    iconAssetId: string | null;
  }>,
) {
  const items = [{
    id: current.id,
    title: current.title,
    icon: current.icon,
    iconAssetId: current.iconAssetId,
  }];
  let parentId = current.parentId;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const parent = scoped.find((document) => document.id === parentId);
    if (!parent) break;
    items.unshift({
      id: parent.id,
      title: parent.title,
      icon: parent.icon,
      iconAssetId: parent.iconAssetId,
    });
    parentId = parent.parentId;
  }
  return items;
}

function compareDocumentPosition(left: DocumentTreeRow, right: DocumentTreeRow) {
  return left.position - right.position || left.id.localeCompare(right.id);
}

async function uniqueGameSlug(userId: string, name: string) {
  const base = slugify(name) || "game";
  const existing = await getDb()
    .select({ slug: games.slug })
    .from(games)
    .where(and(eq(games.userId, userId), sql`${games.slug} like ${`${base}%`}`));
  const used = new Set(existing.map((game) => game.slug));
  let slug = base;
  let suffix = 2;
  while (used.has(slug)) slug = `${base}-${suffix++}`;
  return slug;
}

function documentSlug(title: string) {
  return `${slugify(title) || "page"}-${randomUUID().slice(0, 8)}`;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizeBodyOrThrow(body: unknown): KnowledgePageBodyV1 {
  try {
    return normalizeKnowledgeBody(body);
  } catch (error) {
    throw new PublicHttpError(
      error instanceof Error && error.message.includes("2MB") ? 413 : 400,
      "INVALID_DOCUMENT_BODY",
      error instanceof Error ? error.message : "문서 본문이 올바르지 않습니다.",
    );
  }
}

async function assertOwnedAsset(userId: string, assetId: string | null | undefined) {
  if (!assetId) return;
  await getOwnedAsset(userId, assetId);
}

async function assertOwnedIconAsset(userId: string, assetId: string | null | undefined) {
  if (!assetId) return;
  const asset = await getOwnedAsset(userId, assetId);
  const contentType = asset.contentType.split(";")[0].trim().toLowerCase();
  if (!["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"].includes(contentType)) {
    throw new PublicHttpError(
      400,
      "ICON_IMAGE_REQUIRED",
      "페이지 아이콘은 PNG, JPG, GIF, WebP, AVIF 이미지만 사용할 수 있습니다.",
    );
  }
  if (asset.size === 0) {
    throw new PublicHttpError(
      400,
      "ICON_IMAGE_EMPTY",
      "내용이 있는 페이지 아이콘 이미지를 선택해 주세요.",
    );
  }
}

async function getOwnedAsset(userId: string, assetId: string) {
  const [asset] = await getDb()
    .select({
      id: blobAssets.id,
      contentType: blobAssets.contentType,
      size: blobAssets.size,
    })
    .from(blobAssets)
    .where(and(eq(blobAssets.userId, userId), eq(blobAssets.id, assetId)))
    .limit(1);
  if (!asset) {
    throw new PublicHttpError(404, "ASSET_NOT_FOUND", "첨부파일을 찾을 수 없습니다.");
  }
  return asset;
}
