import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { previewThinkingContext } from "@/modules/thinking/context";
import { thinkingContextRequestSchema, thinkingIdSchema } from "@/modules/thinking/schemas";

export async function POST(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking/context">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const input = thinkingContextRequestSchema.parse(await request.json());
    return Response.json({ context: await previewThinkingContext(user.id, projectId, input.selection) });
  } catch (error) {
    return jsonError(error);
  }
}
