import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import {
  getNotificationOverview,
  updateNotificationPreference,
} from "@/modules/notifications/repository";
import { notificationPreferenceUpdateSchema } from "@/modules/notifications/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json(await getNotificationOverview(user.id));
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = notificationPreferenceUpdateSchema.parse(await request.json());
    const preference = await updateNotificationPreference(user.id, input);
    after(scheduleWorkerWake);
    return Response.json({ preference });
  } catch (error) {
    return jsonError(error);
  }
}
