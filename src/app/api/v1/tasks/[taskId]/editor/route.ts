import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getTaskEditorData } from "@/modules/tasks/repository";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/tasks/[taskId]/editor">,
) {
  try {
    const user = await requireUser();
    const { taskId } = await context.params;
    return Response.json(
      await getTaskEditorData(user.id, taskId, user.timeZone),
    );
  } catch (error) {
    return jsonError(error);
  }
}
