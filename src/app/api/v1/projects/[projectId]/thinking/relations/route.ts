import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createThinkingRelation, unlinkThinkingRelation } from "@/modules/thinking/repository";
import { createRelationSchema, thinkingIdSchema, unlinkRelationSchema } from "@/modules/thinking/schemas";

export async function POST(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/relations">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const input = createRelationSchema.parse(await request.json());
    return Response.json({ relation: await createThinkingRelation(user.id, projectId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/relations">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const input = unlinkRelationSchema.parse(await request.json());
    await unlinkThinkingRelation(user.id, projectId, input.relationId);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
