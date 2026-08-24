import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createTodayDigestSchedule } from "@/modules/notifications/repository";
import { todayDigestScheduleInputSchema } from "@/modules/notifications/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = todayDigestScheduleInputSchema.parse(await request.json());
    const schedule = await createTodayDigestSchedule(user.id, input);
    after(scheduleWorkerWake);
    return Response.json({ schedule }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
