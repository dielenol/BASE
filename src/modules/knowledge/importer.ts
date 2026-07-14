import "server-only";

import { randomUUID } from "node:crypto";

import { del, put } from "@vercel/blob";
import { inArray } from "drizzle-orm";

import { getDb } from "@/db/client";
import { blobAssets } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/http";
import type { NotionPreview } from "@/modules/knowledge/notion";
import {
  commitNotionImport,
  claimNotionImport,
  failNotionImport,
  findGame,
  getNotionImport,
} from "@/modules/knowledge/repository";

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export async function confirmNotionImport(userId: string, importId: string, gameId: string) {
  const [record, game] = await Promise.all([
    getNotionImport(userId, importId),
    findGame(userId, gameId),
  ]);
  if (!record || record.status !== "preview") {
    throw new PublicHttpError(409, "IMPORT_NOT_READY", "확정 가능한 미리보기가 없습니다.");
  }
  if (!game) throw new PublicHttpError(404, "GAME_NOT_FOUND", "게임을 찾을 수 없습니다.");
  const claimed = await claimNotionImport(userId, importId);
  if (!claimed) {
    throw new PublicHttpError(409, "IMPORT_ALREADY_CONFIRMED", "이미 처리 중이거나 완료된 가져오기입니다.");
  }

  const preview = record.preview as unknown as NotionPreview;
  const assets = [];
  try {
    for (const attachment of preview.attachments) {
      assets.push(await copyAttachment(userId, attachment));
    }
    const replacements = new Map(assets.map((asset) => [asset.sourceUrl, `/api/v1/knowledge/assets/${asset.id}`]));
    const body = replaceAttachmentUrls({ blocks: preview.blocks }, replacements);
    return await commitNotionImport(
      userId,
      importId,
      game.id,
      preview,
      body,
      assets.map((asset) => asset.id),
    );
  } catch (error) {
    await cleanupCopiedAssets(assets).catch(() => undefined);
    await failNotionImport(userId, importId).catch(() => undefined);
    throw error;
  }
}

async function cleanupCopiedAssets(assets: Array<typeof blobAssets.$inferSelect>) {
  if (assets.length === 0) return;
  try {
    await del(
      assets.map((asset) => asset.pathname),
      { token: requireEnv("BLOB_READ_WRITE_TOKEN") },
    );
  } catch {
    // Keep the database rows when Blob deletion fails so the orphan remains discoverable.
    return;
  }
  await getDb().delete(blobAssets).where(inArray(blobAssets.id, assets.map((asset) => asset.id)));
}

async function copyAttachment(
  userId: string,
  attachment: { url: string; name: string; contentType?: string },
) {
  const url = new URL(attachment.url);
  if (url.protocol !== "https:") throw new Error("Notion attachment must use HTTPS.");
  const response = await fetch(url, { redirect: "follow", cache: "no-store" });
  if (!response.ok) throw new Error("Unable to download a Notion attachment.");
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_ATTACHMENT_BYTES) {
    throw new PublicHttpError(413, "ATTACHMENT_TOO_LARGE", "20MB보다 큰 첨부파일은 가져올 수 없습니다.");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new PublicHttpError(413, "ATTACHMENT_TOO_LARGE", "20MB보다 큰 첨부파일은 가져올 수 없습니다.");
  }
  const id = randomUUID();
  const filename = attachment.name.replace(/[^a-zA-Z0-9가-힣._-]+/g, "-").slice(-120) || "attachment";
  const pathname = `knowledge/${userId}/${id}/${filename}`;
  const contentType = response.headers.get("content-type") ?? attachment.contentType ?? "application/octet-stream";
  const blob = await put(pathname, bytes, {
    access: "private",
    addRandomSuffix: false,
    contentType,
    token: requireEnv("BLOB_READ_WRITE_TOKEN"),
  });
  const [asset] = await getDb()
    .insert(blobAssets)
    .values({
      id,
      userId,
      pathname,
      contentType,
      size: bytes.byteLength,
      sourceUrl: attachment.url,
      downloadUrl: blob.downloadUrl,
    })
    .returning();
  return asset;
}

function replaceAttachmentUrls(
  value: unknown,
  replacements: Map<string | null, string>,
): Record<string, unknown> {
  return walk(value) as Record<string, unknown>;

  function walk(item: unknown): unknown {
    if (Array.isArray(item)) return item.map(walk);
    if (item && typeof item === "object") {
      return Object.fromEntries(
        Object.entries(item as Record<string, unknown>).map(([key, child]) => [
          key,
          key === "url" && typeof child === "string" && replacements.has(child)
            ? replacements.get(child)
            : walk(child),
        ]),
      );
    }
    return item;
  }
}
