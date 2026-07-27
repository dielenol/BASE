import { jsonError, assertSameOrigin } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getDateKey } from "@/modules/tasks/domain";
import {
  getTaskDetail,
  hardDeleteTask,
  softDeleteTask,
  updateTask,
} from "@/modules/tasks/repository";
import { updateTaskSchema } from "@/modules/tasks/schemas";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/tasks/[taskId]">,
) {
  try {
    const user = await requireUser();
    const { taskId } = await context.params;
    return Response.json({
      task: await getTaskDetail(user.id, taskId),
      timeZone: user.timeZone,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/tasks/[taskId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { taskId } = await context.params;
    const input = updateTaskSchema.parse(await request.json());
    return Response.json({
      task: await updateTask(user.id, taskId, input, {
        minimumDate: getDateKey(new Date(), user.timeZone),
      }),
    });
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
    const permanent = new URL(request.url).searchParams.get("permanent") === "true";
    return Response.json({
      task: permanent
        ? await hardDeleteTask(user.id, taskId)
        : await softDeleteTask(user.id, taskId),
    });
  } catch (error) {
    return jsonError(error);
  }
}
