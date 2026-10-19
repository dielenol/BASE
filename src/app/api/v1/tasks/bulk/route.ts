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
    const { cascade, ids, patch } = taskBulkUpdateSchema.parse(await request.json());
    const updatedIds = await updateTasksBulk(user.id, ids, patch, {
      minimumDate: getDateKey(new Date(), user.timeZone),
      hierarchyConfirmed: cascade === true,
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
    const deletedIds = await softDeleteTasksBulk(user.id, input.ids, {
      hierarchyConfirmed: input.cascade === true,
      stopRecurring: input.stopRecurring === true,
    });
    return Response.json({ deletedIds, deletedCount: deletedIds.length });
  } catch (error) {
    return jsonError(error);
  }
}
