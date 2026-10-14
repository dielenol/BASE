import "server-only";

import { randomUUID } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { getDb } from "@/db/client";
import { careerAssets, users } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { PublicHttpError } from "@/lib/errors";
import { isPublicCareerAsset } from "./publication";

export const MAX_CAREER_IMAGE_BYTES = 5 * 1024 * 1024;
export function validateCareerImage(bytes: Uint8Array, contentType: string) {
  if (!bytes.length || bytes.length > MAX_CAREER_IMAGE_BYTES) {
    throw new PublicHttpError(413, "IMAGE_TOO_LARGE", "이미지는 5MB까지 업로드할 수 있습니다.");
  }
  const type = contentType.toLowerCase();
  const prefix = (signature: number[]) => signature.every((value, index) => bytes[index] === value);
  const valid = (type === "image/png" && prefix([137,80,78,71,13,10,26,10]))
    || (type === "image/jpeg" && prefix([255,216,255]))
    || (type === "image/gif" && ["GIF87a", "GIF89a"].includes(Buffer.from(bytes.subarray(0,6)).toString("ascii")))
    || (type === "image/webp" && Buffer.from(bytes.subarray(0,4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8,12)).toString("ascii") === "WEBP");
  if (!valid) throw new PublicHttpError(400, "INVALID_IMAGE", "PNG, JPEG, GIF, WebP 이미지 파일을 선택해 주세요.");
  return type;
}
export async function createCareerAsset(userId: string, file: File) {
  if (file.size > MAX_CAREER_IMAGE_BYTES) throw new PublicHttpError(413, "IMAGE_TOO_LARGE", "이미지는 5MB까지 업로드할 수 있습니다.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const contentType = validateCareerImage(bytes, file.type);
  const id = randomUUID();
  const extension = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[contentType];
  const pathname = `career/${userId}/${id}.${extension}`;
  const originalName = file.name.replace(/[\r\n"\\/]/g, "-").slice(0, 240) || `image.${extension}`;
  await put(pathname, bytes, { access: "private", addRandomSuffix: false, contentType, token: requireEnv("BLOB_READ_WRITE_TOKEN") });
  try {
    const [asset] = await getDb().insert(careerAssets).values({ id, userId, pathname, contentType, size: bytes.length, originalName }).returning();
    return { id: asset.id, url: `/api/v1/career/assets/${asset.id}`, name: asset.originalName, contentType: asset.contentType, size: asset.size };
  } catch (error) {
    await del(pathname, { token: requireEnv("BLOB_READ_WRITE_TOKEN") }).catch(() => undefined);
    throw error;
  }
}
export async function careerAssetResponse(assetId: string, userId?: string) {
  if (!z.uuid().safeParse(assetId).success) throw missingAsset();
  let ownerId = userId;
  if (!ownerId) {
    if (!await isPublicCareerAsset(assetId)) throw missingAsset();
    const email = process.env.ALLOWED_GOOGLE_EMAIL?.trim().toLowerCase();
    if (!email) throw missingAsset();
    const [owner] = await getDb().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    ownerId = owner?.id;
    if (!ownerId) throw missingAsset();
  }
  const [asset] = await getDb().select().from(careerAssets).where(and(eq(careerAssets.id, assetId), eq(careerAssets.userId, ownerId))).limit(1);
  if (!asset || !asset.pathname.startsWith(`career/${ownerId}/`)) throw missingAsset();
  const blob = await get(asset.pathname, { access: "private", token: requireEnv("BLOB_READ_WRITE_TOKEN"), useCache: false });
  if (!blob || blob.statusCode !== 200) throw missingAsset();
  if (blob.blob.contentType.split(";")[0].toLowerCase() !== asset.contentType) throw missingAsset();
  return new Response(blob.stream, { headers: {
    "content-type": asset.contentType, "content-length": String(blob.blob.size), "content-disposition": "inline",
    "cache-control": "private, no-store, max-age=0", "content-security-policy": "default-src 'none'; sandbox",
    "cross-origin-resource-policy": "same-origin", "x-content-type-options": "nosniff", "x-robots-tag": "noindex, nofollow",
  } });
}
function missingAsset() { return new PublicHttpError(404, "ASSET_NOT_FOUND", "이미지를 찾을 수 없습니다."); }
