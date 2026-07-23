import "server-only";

import { and, asc, eq, like, lt, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { blobAssets, documents, games } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";

type DeleteBlob = (pathname: string) => Promise<void>;

export async function getUnusedKnowledgeAsset(userId: string, assetId: string) {
  const [asset] = await getDb()
    .select()
    .from(blobAssets)
    .where(and(eq(blobAssets.userId, userId), eq(blobAssets.id, assetId)))
    .limit(1);
  if (!asset || !asset.pathname.startsWith(`knowledge/${userId}/`)) {
    throw new PublicHttpError(404, "ASSET_NOT_FOUND", "첨부파일을 찾을 수 없습니다.");
  }
  if (await isKnowledgeAssetReferenced(userId, asset.id)) {
    throw new PublicHttpError(409, "ASSET_IN_USE", "사용 중인 첨부파일은 삭제할 수 없습니다.");
  }
  return asset;
}

export async function deleteUnusedKnowledgeAsset(
  userId: string,
  assetId: string,
  deleteBlob: DeleteBlob,
) {
  const asset = await getUnusedKnowledgeAsset(userId, assetId);
  await deleteBlob(asset.pathname);
  await getDb()
    .delete(blobAssets)
    .where(and(eq(blobAssets.userId, userId), eq(blobAssets.id, asset.id)));
  return asset;
}

export function listKnowledgeAssetCleanupCandidates({
  olderThan,
  limit = 100,
}: {
  olderThan: Date;
  limit?: number;
}) {
  return getDb()
    .select({
      id: blobAssets.id,
      userId: blobAssets.userId,
      pathname: blobAssets.pathname,
      createdAt: blobAssets.createdAt,
    })
    .from(blobAssets)
    .where(
      and(
        lt(blobAssets.createdAt, olderThan),
        like(blobAssets.pathname, "knowledge/%"),
        sql<boolean>`not exists (
          select 1 from ${documents}
          where ${documents.userId} = ${blobAssets.userId}
            and (
              ${documents.coverAssetId} = ${blobAssets.id}
              or ${documents.body}::text like ('%' || ${blobAssets.id}::text || '%')
            )
        )`,
        sql<boolean>`not exists (
          select 1 from ${games}
          where ${games.userId} = ${blobAssets.userId}
            and ${games.coverAssetId} = ${blobAssets.id}
        )`,
      ),
    )
    .orderBy(asc(blobAssets.createdAt))
    .limit(Math.min(Math.max(limit, 1), 1_000));
}

export async function isKnowledgeAssetReferenced(userId: string, assetId: string) {
  const [documentCover, gameCover, documentBody] = await Promise.all([
    getDb()
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.userId, userId), eq(documents.coverAssetId, assetId)))
      .limit(1),
    getDb()
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.userId, userId), eq(games.coverAssetId, assetId)))
      .limit(1),
    getDb()
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.userId, userId),
          sql<boolean>`${documents.body}::text like ${`%${assetId}%`}`,
        ),
      )
      .limit(1),
  ]);
  return Boolean(documentCover[0] || gameCover[0] || documentBody[0]);
}
