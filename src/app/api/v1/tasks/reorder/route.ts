import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { reorderTasks } from "@/modules/tasks/repository";
import { taskReorderSchema } from "@/modules/tasks/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = taskReorderSchema.parse(await request.json());
    return Response.json({ ids: await reorderTasks(user.id, input.ids) });
  } catch (error) {
    return jsonError(error);
  }
}
