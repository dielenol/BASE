import { jsonError, assertSameOrigin } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { softDeleteTask, updateTask } from "@/modules/tasks/repository";
import { updateTaskSchema } from "@/modules/tasks/schemas";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/tasks/[taskId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { taskId } = await context.params;
    const input = updateTaskSchema.parse(await request.json());
    return Response.json({ task: await updateTask(user.id, taskId, input) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/tasks/[taskId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { taskId } = await context.params;
    return Response.json({ task: await softDeleteTask(user.id, taskId) });
  } catch (error) {
    return jsonError(error);
  }
}
