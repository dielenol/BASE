import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getDateKey } from "@/modules/tasks/domain";
import { updateTasksBulk } from "@/modules/tasks/repository";
import { taskBulkUpdateSchema } from "@/modules/tasks/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = taskBulkUpdateSchema.parse(await request.json());
    const updatedIds = await updateTasksBulk(user.id, input.ids, input.patch, {
      minimumDate: getDateKey(new Date(), user.timeZone),
    });
    return Response.json({ updatedIds, updatedCount: updatedIds.length });
  } catch (error) {
    return jsonError(error);
  }
}
