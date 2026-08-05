import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  getTaskDetail,
  listAreas,
  listProjects,
  listTags,
  listTasks,
} from "@/modules/tasks/repository";
import type { TaskEditorPayload } from "@/modules/tasks/types";

export async function GET(
  _request: Request,
  context: RouteContext<"/api/v1/tasks/[taskId]/editor">,
) {
  try {
    const user = await requireUser();
    const { taskId } = await context.params;
    const [task, projects, areas, tags, parentCandidates] = await Promise.all([
      getTaskDetail(user.id, taskId),
      listProjects(user.id),
      listAreas(user.id),
      listTags(user.id),
      listTasks(user.id, { view: "all", limit: 200 }),
    ]);
    const payload: TaskEditorPayload = {
      task,
      timeZone: user.timeZone,
      options: { projects, areas, tags, parentCandidates },
    };
    return Response.json(payload);
  } catch (error) {
    return jsonError(error);
  }
}
