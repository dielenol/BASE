import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listThinkingProposals } from "@/modules/thinking/proposals";
import { listThinkingProposalsSchema, thinkingIdSchema } from "@/modules/thinking/schemas";

export async function GET(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/proposals">) {
  try {
    const user = await requireUser();
    const projectId = thinkingIdSchema.parse((await context.params).projectId);
    const query = new URL(request.url).searchParams;
    const input = listThinkingProposalsSchema.parse({
      offset: query.get("offset") ?? undefined,
      limit: query.get("limit") ?? undefined,
    });
    return Response.json(await listThinkingProposals(user.id, projectId, input));
  } catch (error) {
    return jsonError(error);
  }
}
