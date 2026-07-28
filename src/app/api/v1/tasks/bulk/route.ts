import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getDateKey } from "@/modules/tasks/domain";
import {
  softDeleteTasksBulk,
  updateTasksBulk,
} from "@/modules/tasks/repository";
import {
  taskBulkDeleteSchema,
  taskBulkUpdateSchema,
} from "@/modules/tasks/schemas";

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

export async function DELETE(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = taskBulkDeleteSchema.parse(await request.json());
    const deletedIds = await softDeleteTasksBulk(user.id, input.ids);
    return Response.json({ deletedIds, deletedCount: deletedIds.length });
  } catch (error) {
    return jsonError(error);
  }
}
