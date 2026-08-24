import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  deleteTodayDigestSchedule,
  updateTodayDigestSchedule,
} from "@/modules/notifications/repository";
import {
  todayDigestScheduleInputSchema,
  todayDigestScheduleParamsSchema,
} from "@/modules/notifications/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function PUT(
  request: Request,
  context: RouteContext<"/api/v1/notifications/digest-schedules/[scheduleId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { scheduleId } = todayDigestScheduleParamsSchema.parse(
      await context.params,
    );
    const input = todayDigestScheduleInputSchema.parse(await request.json());
    const schedule = await updateTodayDigestSchedule(
      user.id,
      scheduleId,
      input,
    );
    after(scheduleWorkerWake);
    return Response.json({ schedule });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(
  request: Request,
  context: RouteContext<"/api/v1/notifications/digest-schedules/[scheduleId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { scheduleId } = todayDigestScheduleParamsSchema.parse(
      await context.params,
    );
    await deleteTodayDigestSchedule(user.id, scheduleId);
    after(scheduleWorkerWake);
    return new Response(null, { status: 204 });
  } catch (error) {
    return jsonError(error);
  }
}
