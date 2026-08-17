import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { scheduleWorkerWake } from "@/modules/notifications/wake";
import { updateUserTimeZone } from "@/modules/settings/repository";
import { timeZoneSchema } from "@/modules/settings/schemas";

export async function PATCH(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = timeZoneSchema.parse(await request.json());
    const updatedUser = await updateUserTimeZone(user.id, input.timeZone);
    after(scheduleWorkerWake);
    return Response.json({ user: updatedUser });
  } catch (error) {
    return jsonError(error);
  }
}
