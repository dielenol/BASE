import { del, get } from "@vercel/blob";
import { and, eq } from "drizzle-orm";

import { getDb } from "@/db/client";
import { blobAssets } from "@/db/schema";
import { requireEnv } from "@/lib/env";
import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteUnusedKnowledgeAsset } from "@/modules/knowledge/assets";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/knowledge/assets/[assetId]">,
) {
  try {
    const user = await requireUser();
    const { assetId } = await context.params;
    const [asset] = await getDb()
      .select()
      .from(blobAssets)
      .where(and(eq(blobAssets.id, assetId), eq(blobAssets.userId, user.id)))
      .limit(1);
    if (!asset) throw new PublicHttpError(404, "ASSET_NOT_FOUND", "첨부파일을 찾을 수 없습니다.");
    const blob = await get(asset.pathname, {
      access: "private",
      token: requireEnv("BLOB_READ_WRITE_TOKEN"),
    });
    if (!blob || blob.statusCode !== 200) {
      throw new PublicHttpError(404, "ASSET_NOT_FOUND", "첨부파일을 찾을 수 없습니다.");
    }
    const safeInlineTypes = new Set([
      "image/avif",
      "image/gif",
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
    const normalizedContentType = blob.blob.contentType.split(";")[0].trim().toLowerCase();
    const disposition = safeInlineTypes.has(normalizedContentType) ? "inline" : "attachment";
    const filename = asset.pathname.split("/").at(-1)?.replace(/["\\]/g, "-") ?? "attachment";
    return new Response(blob.stream, {
      headers: {
        "content-type": blob.blob.contentType,
        "content-length": String(blob.blob.size),
        "content-disposition": `${disposition}; filename="${filename}"`,
        "cache-control": "private, no-store",
        "content-security-policy": "default-src 'none'; sandbox",
        "cross-origin-resource-policy": "same-origin",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/assets/[assetId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { assetId } = await context.params;
    const asset = await deleteUnusedKnowledgeAsset(user.id, assetId, async (pathname) => {
      await del(pathname, { token: requireEnv("BLOB_READ_WRITE_TOKEN") });
    });
    return Response.json({ asset: { id: asset.id } });
  } catch (error) {
    return jsonError(error);
  }
}
