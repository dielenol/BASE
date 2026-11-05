import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getThinkingDetail, trashThinkingThought, updateThinkingThought } from "@/modules/thinking/repository";
import { thinkingIdSchema, updateThoughtSchema } from "@/modules/thinking/schemas";

export async function GET(_request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/thoughts/[thoughtId]">) {
  try {
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const thoughtId = thinkingIdSchema.parse(params.thoughtId);
    return Response.json(await getThinkingDetail(user.id, projectId, thoughtId));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/thoughts/[thoughtId]">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const thoughtId = thinkingIdSchema.parse(params.thoughtId);
    const input = updateThoughtSchema.parse(await request.json());
    return Response.json({ thought: await updateThinkingThought(user.id, projectId, thoughtId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/thoughts/[thoughtId]">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const thoughtId = thinkingIdSchema.parse(params.thoughtId);
    await trashThinkingThought(user.id, projectId, thoughtId);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
