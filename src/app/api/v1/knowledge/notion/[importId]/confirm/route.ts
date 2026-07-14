import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { confirmNotionImport } from "@/modules/knowledge/importer";

export async function POST(
  request: Request,
  context: RouteContext<"/api/v1/knowledge/notion/[importId]/confirm">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { importId } = await context.params;
    const { gameId } = z.object({ gameId: z.string().uuid() }).parse(await request.json());
    return Response.json({ result: await confirmNotionImport(user.id, importId, gameId) });
  } catch (error) {
    return jsonError(error);
  }
}
