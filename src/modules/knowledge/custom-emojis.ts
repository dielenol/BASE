import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { customEmojis } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import {
  createKnowledgeAsset,
  removeUnusedKnowledgeAsset,
} from "@/modules/knowledge/assets";
import { customEmojiNameSchema } from "@/modules/knowledge/schemas";

const MAX_CUSTOM_EMOJI_BYTES = 1024 * 1024;
const CUSTOM_EMOJI_CONTENT_TYPES = new Set([
  "image/avif",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export type CustomEmojiItem = {
  id: string;
  name: string;
  assetId: string;
};

export function listCustomEmojis(userId: string): Promise<CustomEmojiItem[]> {
  return getDb()
    .select({
      id: customEmojis.id,
      name: customEmojis.name,
      assetId: customEmojis.assetId,
    })
    .from(customEmojis)
    .where(eq(customEmojis.userId, userId))
    .orderBy(asc(customEmojis.name));
}

export async function createCustomEmoji(userId: string, name: string, file: File) {
  const normalizedName = customEmojiNameSchema.parse(name);
  const contentType = file.type.split(";")[0].trim().toLowerCase();
  if (!CUSTOM_EMOJI_CONTENT_TYPES.has(contentType)) {
    throw new PublicHttpError(
      400,
      "CUSTOM_EMOJI_IMAGE_REQUIRED",
      "커스텀 이모지는 PNG, JPG, GIF, WebP, AVIF 이미지만 사용할 수 있습니다.",
    );
  }
  if (file.size === 0) {
    throw new PublicHttpError(
      400,
      "CUSTOM_EMOJI_EMPTY_FILE",
      "내용이 있는 커스텀 이모지 이미지를 선택해 주세요.",
    );
  }
  if (file.size > MAX_CUSTOM_EMOJI_BYTES) {
    throw new PublicHttpError(
      413,
      "CUSTOM_EMOJI_TOO_LARGE",
      "커스텀 이모지 이미지는 1MB까지 업로드할 수 있습니다.",
    );
  }

  const [existing] = await getDb()
    .select({ id: customEmojis.id })
    .from(customEmojis)
    .where(and(eq(customEmojis.userId, userId), eq(customEmojis.name, normalizedName)))
    .limit(1);
  if (existing) throw duplicateNameError();

  const asset = await createKnowledgeAsset(userId, file, MAX_CUSTOM_EMOJI_BYTES);
  try {
    const [emoji] = await getDb()
      .insert(customEmojis)
      .values({ userId, name: normalizedName, assetId: asset.id })
      .returning({
        id: customEmojis.id,
        name: customEmojis.name,
        assetId: customEmojis.assetId,
      });
    return emoji;
  } catch (error) {
    await removeUnusedKnowledgeAsset(userId, asset.id).catch(() => undefined);
    if (isUniqueViolation(error)) throw duplicateNameError();
    throw error;
  }
}

export async function deleteCustomEmoji(userId: string, emojiId: string) {
  const [emoji] = await getDb()
    .delete(customEmojis)
    .where(and(eq(customEmojis.userId, userId), eq(customEmojis.id, emojiId)))
    .returning({
      id: customEmojis.id,
      name: customEmojis.name,
      assetId: customEmojis.assetId,
    });
  if (!emoji) {
    throw new PublicHttpError(
      404,
      "CUSTOM_EMOJI_NOT_FOUND",
      "커스텀 이모지를 찾을 수 없습니다.",
    );
  }

  try {
    await removeUnusedKnowledgeAsset(userId, emoji.assetId);
  } catch (error) {
    if (!(error instanceof PublicHttpError && error.code === "ASSET_IN_USE")) {
      console.error("Custom emoji asset cleanup deferred", {
        emojiId: emoji.id,
        name: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
  return emoji;
}

function duplicateNameError() {
  return new PublicHttpError(
    409,
    "CUSTOM_EMOJI_NAME_TAKEN",
    "이미 사용 중인 커스텀 이모지 이름입니다.",
  );
}

function isUniqueViolation(error: unknown) {
  let current = error;
  for (let depth = 0; depth < 5; depth += 1) {
    if (!current || typeof current !== "object") return false;
    if ("code" in current && current.code === "23505") return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}
