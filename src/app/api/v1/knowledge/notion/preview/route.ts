import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { previewNotionPage } from "@/modules/knowledge/notion";
import { createNotionPreview } from "@/modules/knowledge/repository";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { sourceUrl } = z.object({ sourceUrl: z.string().url() }).parse(await request.json());
    const preview = await previewNotionPage(sourceUrl);
    const record = await createNotionPreview(user.id, preview);
    return Response.json({ importId: record.id, preview });
  } catch (error) {
    return jsonError(error);
  }
}
