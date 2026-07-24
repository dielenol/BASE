import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createKnowledgeAsset } from "@/modules/knowledge/assets";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new PublicHttpError(400, "FILE_REQUIRED", "업로드할 파일을 선택해 주세요.");
    }
    const asset = await createKnowledgeAsset(user.id, file);
    return Response.json(
      {
        asset: {
          id: asset.id,
          name: asset.pathname.split("/").at(-1) ?? "attachment",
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
