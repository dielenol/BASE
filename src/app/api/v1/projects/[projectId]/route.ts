import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  getProjectDetail,
  softDeleteProject,
  updateProject,
} from "@/modules/tasks/repository";
import { updateProjectSchema } from "@/modules/tasks/schemas";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/projects/[projectId]">,
) {
  try {
    const user = await requireUser();
    const { projectId } = await context.params;
    return Response.json({ project: await getProjectDetail(user.id, projectId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/projects/[projectId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { projectId } = await context.params;
    const input = updateProjectSchema.parse(await request.json());
    return Response.json({ project: await updateProject(user.id, projectId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/projects/[projectId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { projectId } = await context.params;
    return Response.json({ project: await softDeleteProject(user.id, projectId) });
  } catch (error) {
    return jsonError(error);
  }
}
