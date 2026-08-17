import { after } from "next/server";
import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { deleteCalendarEvent, updateCalendarEvent } from "@/modules/calendar/mutations";
import { updateCalendarEventSchema } from "@/modules/calendar/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/calendar/events/[eventId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { eventId } = await context.params;
    const input = updateCalendarEventSchema.parse(await request.json());
    const result = await updateCalendarEvent(user.id, eventId, input);
    after(scheduleWorkerWake);
    return Response.json(result, { status: result.queued ? 202 : 200 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/calendar/events/[eventId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { eventId } = await context.params;
    const { expectedEtag } = z
      .object({ expectedEtag: z.string().min(1) })
      .parse(await request.json());
    const result = await deleteCalendarEvent(user.id, eventId, expectedEtag);
    after(scheduleWorkerWake);
    return Response.json(result, { status: result.queued ? 202 : 200 });
  } catch (error) {
    return jsonError(error);
  }
}
