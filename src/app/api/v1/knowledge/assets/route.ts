import { randomUUID } from "node:crypto";

import { del, put } from "@vercel/blob";

import { getDb } from "@/db/client";
import { blobAssets } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";

const MAX_ASSET_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new PublicHttpError(400, "FILE_REQUIRED", "업로드할 파일을 선택해 주세요.");
    }
    if (file.size > MAX_ASSET_BYTES) {
      throw new PublicHttpError(413, "ASSET_TOO_LARGE", "파일은 20MB까지 업로드할 수 있습니다.");
    }

    const id = randomUUID();
    const filename = sanitizeFilename(file.name);
    const pathname = `knowledge/${user.id}/${id}/${filename}`;
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.byteLength > MAX_ASSET_BYTES) {
      throw new PublicHttpError(413, "ASSET_TOO_LARGE", "파일은 20MB까지 업로드할 수 있습니다.");
    }
    const contentType = file.type || "application/octet-stream";
    const blob = await put(pathname, bytes, {
      access: "private",
      addRandomSuffix: false,
      contentType,
      token: requireEnv("BLOB_READ_WRITE_TOKEN"),
    });
    let asset: typeof blobAssets.$inferSelect;
    try {
      [asset] = await getDb()
        .insert(blobAssets)
        .values({
          id,
          userId: user.id,
          pathname,
          contentType,
          size: bytes.byteLength,
          downloadUrl: blob.downloadUrl,
        })
        .returning();
    } catch (error) {
      await del(pathname, { token: requireEnv("BLOB_READ_WRITE_TOKEN") }).catch(() => undefined);
      throw error;
    }
    return Response.json(
      {
        asset: {
          id: asset.id,
          name: filename,
          contentType: asset.contentType,
          size: asset.size,
          url: `/api/v1/knowledge/assets/${asset.id}`,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}

function sanitizeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9가-힣._-]+/g, "-").slice(-120) || "attachment";
}
