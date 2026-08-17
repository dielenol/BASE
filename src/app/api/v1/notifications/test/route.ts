import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createTestNotificationJob } from "@/modules/notifications/repository";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const job = await createTestNotificationJob(user.id);
    after(scheduleWorkerWake);
    return Response.json({ jobId: job.id }, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
