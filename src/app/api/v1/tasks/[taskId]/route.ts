import { jsonError, assertSameOrigin } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getDateKey } from "@/modules/tasks/domain";
import {
  getTaskDetail,
  hardDeleteTask,
  softDeleteTask,
  updateTask,
} from "@/modules/tasks/repository";
import { updateTaskRequestSchema } from "@/modules/tasks/schemas";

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
    const { cascade, ...input } = updateTaskRequestSchema.parse(await request.json());
    return Response.json({
      task: await updateTask(user.id, taskId, input, {
        minimumDate: getDateKey(new Date(), user.timeZone),
        hierarchyConfirmed: cascade !== undefined,
        cascadeDescendants: cascade !== false,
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
    const searchParams = new URL(request.url).searchParams;
    const permanent = searchParams.get("permanent") === "true";
    const hierarchyConfirmed = searchParams.get("cascade") === "true";
    return Response.json({
      task: permanent
        ? await hardDeleteTask(user.id, taskId, { hierarchyConfirmed })
        : await softDeleteTask(user.id, taskId, { hierarchyConfirmed }),
    });
  } catch (error) {
    return jsonError(error);
  }
}
