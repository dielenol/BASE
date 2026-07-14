import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { previewNotionPage } from "@/modules/knowledge/notion";
import {
  createNotionPreview,
  findGame,
  getNotionChangeSummary,
} from "@/modules/knowledge/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { sourceUrl, gameId } = z
      .object({ sourceUrl: z.string().url(), gameId: z.string().uuid() })
      .parse(await request.json());
    if (!(await findGame(user.id, gameId))) {
      return Response.json({ error: "GAME_NOT_FOUND", message: "게임을 찾을 수 없습니다." }, { status: 404 });
    }
    const preview = await previewNotionPage(sourceUrl);
    const record = await createNotionPreview(user.id, preview);
    const changes = await getNotionChangeSummary(user.id, gameId, preview);
    return Response.json({ importId: record.id, preview: { ...preview, changes } });
  } catch (error) {
    return jsonError(error);
  }
}
