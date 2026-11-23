import "server-only";

import { randomUUID } from "node:crypto";

import { del, put } from "@vercel/blob";
import { and, asc, eq, like, lt, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { blobAssets, customEmojis, documents, games, thinkingEvents, thinkingSources, thinkingProposals } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";

type DeleteBlob = (pathname: string) => Promise<void>;

export const MAX_KNOWLEDGE_ASSET_BYTES = 20 * 1024 * 1024;

export async function createKnowledgeAsset(
  userId: string,
  file: File,
  maxBytes = MAX_KNOWLEDGE_ASSET_BYTES,
) {
  if (file.size > maxBytes) throw assetTooLarge(maxBytes);

  const id = randomUUID();
  const filename = sanitizeFilename(file.name);
  const pathname = `knowledge/${userId}/${id}/${filename}`;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw assetTooLarge(maxBytes);

  const blob = await put(pathname, bytes, {
    access: "private",
    addRandomSuffix: false,
    contentType: file.type || "application/octet-stream",
    token: requireEnv("BLOB_READ_WRITE_TOKEN"),
  });
  try {
    const [asset] = await getDb()
      .insert(blobAssets)
      .values({
        id,
        userId,
        pathname,
        contentType: file.type || "application/octet-stream",
        size: bytes.byteLength,
        downloadUrl: blob.downloadUrl,
      })
      .returning();
    return asset;
  } catch (error) {
    await del(pathname, { token: requireEnv("BLOB_READ_WRITE_TOKEN") }).catch(() => undefined);
    throw error;
  }
}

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

export function removeUnusedKnowledgeAsset(userId: string, assetId: string) {
  return deleteUnusedKnowledgeAsset(userId, assetId, async (pathname) => {
    await del(pathname, { token: requireEnv("BLOB_READ_WRITE_TOKEN") });
  });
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
              ${documents.iconAssetId} = ${blobAssets.id}
              or ${documents.coverAssetId} = ${blobAssets.id}
              or ${documents.body}::text like ('%' || ${blobAssets.id}::text || '%')
            )
        )`,
        sql<boolean>`not exists (
          select 1 from ${games}
          where ${games.userId} = ${blobAssets.userId}
            and (
              ${games.iconAssetId} = ${blobAssets.id}
              or ${games.coverAssetId} = ${blobAssets.id}
            )
        )`,
        sql<boolean>`not exists (
          select 1 from ${customEmojis}
          where ${customEmojis.userId} = ${blobAssets.userId}
            and ${customEmojis.assetId} = ${blobAssets.id}
        )`,
        sql<boolean>`not exists (select 1 from ${thinkingEvents} where ${thinkingEvents.userId} = ${blobAssets.userId} and ${thinkingEvents.payload}::text like ('%' || ${blobAssets.id}::text || '%'))`,
        sql<boolean>`not exists (select 1 from ${thinkingSources} where ${thinkingSources.userId} = ${blobAssets.userId} and ${thinkingSources.snapshot}::text like ('%' || ${blobAssets.id}::text || '%'))`,
        sql<boolean>`not exists (select 1 from ${thinkingProposals} where ${thinkingProposals.userId} = ${blobAssets.userId} and (${thinkingProposals.context}::text || ${thinkingProposals.payload}::text) like ('%' || ${blobAssets.id}::text || '%'))`,
      ),
    )
    .orderBy(asc(blobAssets.createdAt))
    .limit(Math.min(Math.max(limit, 1), 1_000));
}

export async function isKnowledgeAssetReferenced(userId: string, assetId: string) {
  const [documentIcon, documentCover, gameIcon, gameCover, documentBody, customEmoji, thoughtEvent, thoughtSource, thoughtProposal] = await Promise.all([
    getDb()
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.userId, userId), eq(documents.iconAssetId, assetId)))
      .limit(1),
    getDb()
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.userId, userId), eq(documents.coverAssetId, assetId)))
      .limit(1),
    getDb()
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.userId, userId), eq(games.iconAssetId, assetId)))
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
    getDb()
      .select({ id: customEmojis.id })
      .from(customEmojis)
      .where(and(eq(customEmojis.userId, userId), eq(customEmojis.assetId, assetId)))
      .limit(1),
    getDb().select({ id: thinkingEvents.id }).from(thinkingEvents).where(and(eq(thinkingEvents.userId, userId), sql<boolean>`${thinkingEvents.payload}::text like ${`%${assetId}%`}`)).limit(1),
    getDb().select({ id: thinkingSources.id }).from(thinkingSources).where(and(eq(thinkingSources.userId, userId), sql<boolean>`${thinkingSources.snapshot}::text like ${`%${assetId}%`}`)).limit(1),
    getDb().select({ id: thinkingProposals.id }).from(thinkingProposals).where(and(eq(thinkingProposals.userId, userId), sql<boolean>`(${thinkingProposals.context}::text || ${thinkingProposals.payload}::text) like ${`%${assetId}%`}`)).limit(1),
  ]);
  return Boolean(
    documentIcon[0]
      || documentCover[0]
      || gameIcon[0]
      || gameCover[0]
      || documentBody[0]
      || customEmoji[0]
      || thoughtEvent[0] || thoughtSource[0] || thoughtProposal[0],
  );
}

function sanitizeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9가-힣._-]+/g, "-").slice(-120) || "attachment";
}

function assetTooLarge(maxBytes: number) {
  const megabytes = Math.max(1, Math.floor(maxBytes / 1024 / 1024));
  return new PublicHttpError(
    413,
    "ASSET_TOO_LARGE",
    `파일은 ${megabytes}MB까지 업로드할 수 있습니다.`,
  );
}
