import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { linkThinkingDocument, unlinkThinkingThought } from "@/modules/thinking/repository";
import { linkThoughtSchema, thinkingIdSchema, unlinkThoughtSchema } from "@/modules/thinking/schemas";

export async function POST(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/links">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const input = linkThoughtSchema.parse(await request.json());
    return Response.json({ thought: await linkThinkingDocument(user.id, projectId, input.documentId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/links">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const input = unlinkThoughtSchema.parse(await request.json());
    await unlinkThinkingThought(user.id, projectId, input.thoughtId);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
