import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getThinkingProposal } from "@/modules/thinking/proposals";
import { thinkingIdSchema } from "@/modules/thinking/schemas";

export async function GET(_request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/proposals/[proposalId]">) {
  try {
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const proposalId = thinkingIdSchema.parse(params.proposalId);
    return Response.json({ proposal: await getThinkingProposal(user.id, projectId, proposalId) });
  } catch (error) {
    return jsonError(error);
  }
}
