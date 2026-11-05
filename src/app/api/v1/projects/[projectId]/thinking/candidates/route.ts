import { z } from "zod";

import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listThinkingCandidates } from "@/modules/thinking/repository";
import { thinkingIdSchema } from "@/modules/thinking/schemas";

export async function GET(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/candidates">) {
  try {
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const query = z.string().trim().max(200).optional().parse(new URL(request.url).searchParams.get("q") ?? undefined);
    return Response.json({ documents: await listThinkingCandidates(user.id, projectId, query) });
  } catch (error) {
    return jsonError(error);
  }
}
