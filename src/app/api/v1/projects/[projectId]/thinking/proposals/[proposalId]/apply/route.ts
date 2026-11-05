import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { applyThinkingProposal } from "@/modules/thinking/proposals";
import { applyThinkingProposalSchema, thinkingIdSchema } from "@/modules/thinking/schemas";

export async function POST(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/proposals/[proposalId]/apply">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const proposalId = thinkingIdSchema.parse(params.proposalId);
    const input = applyThinkingProposalSchema.parse(await request.json());
    return Response.json({ result: await applyThinkingProposal(user.id, projectId, proposalId, input) });
  } catch (error) {
    return jsonError(error);
  }
}
