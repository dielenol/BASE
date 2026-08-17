import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteTimeBlock, updateTimeBlock } from "@/modules/calendar/mutations";
import { timeBlockUpdateSchema } from "@/modules/calendar/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/calendar/time-blocks/[timeBlockId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { timeBlockId } = await context.params;
    const input = timeBlockUpdateSchema.parse(await request.json());
    const result = await updateTimeBlock(user.id, timeBlockId, input);
    after(scheduleWorkerWake);
    return Response.json(result, { status: result.queued ? 202 : 200 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/calendar/time-blocks/[timeBlockId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { timeBlockId } = await context.params;
    const result = await deleteTimeBlock(user.id, timeBlockId);
    after(scheduleWorkerWake);
    return Response.json(result, { status: result.queued ? 202 : 200 });
  } catch (error) {
    return jsonError(error);
  }
}
