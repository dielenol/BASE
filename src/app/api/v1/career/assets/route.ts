import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createCareerAsset } from "@/modules/career/assets";
export async function POST(request: Request) {
  try { assertSameOrigin(request); const user = await requireUser(); const form = await request.formData(); const file = form.get("file"); if (!(file instanceof File)) throw new PublicHttpError(400, "FILE_REQUIRED", "이미지를 선택해 주세요."); return Response.json({ asset: await createCareerAsset(user.id, file) }, { status: 201 }); }
  catch (error) { return jsonError(error); }
}
