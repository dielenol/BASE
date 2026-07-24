import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  createCustomEmoji,
  listCustomEmojis,
} from "@/modules/knowledge/custom-emojis";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ emojis: await listCustomEmojis(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new PublicHttpError(
        400,
        "FILE_REQUIRED",
        "커스텀 이모지 이미지를 선택해 주세요.",
      );
    }
    const emoji = await createCustomEmoji(
      user.id,
      String(formData.get("name") ?? ""),
      file,
    );
    return Response.json({ emoji }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
