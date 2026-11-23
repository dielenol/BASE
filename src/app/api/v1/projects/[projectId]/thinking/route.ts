import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createThinkingThought, getThinkingWorkspace } from "@/modules/thinking/repository";
import { createThoughtSchema, thinkingIdSchema } from "@/modules/thinking/schemas";

export async function GET(_request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking">) {
  try {
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    return Response.json(await getThinkingWorkspace(user.id, projectId));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request, context: RouteContext<"/api/v1/projects/[projectId]/thinking">) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = await context.params;
    const projectId = thinkingIdSchema.parse(params.projectId);
    const input = createThoughtSchema.parse(await request.json());
    return Response.json({ thought: await createThinkingThought(user.id, projectId, input) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
