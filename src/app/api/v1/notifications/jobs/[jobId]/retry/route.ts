import { after } from "next/server";
import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { retryNotificationJob } from "@/modules/notifications/repository";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(
  request: Request,
  context: RouteContext<"/api/v1/notifications/jobs/[jobId]/retry">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const params = z.object({ jobId: z.string().uuid() }).parse(await context.params);
    const job = await retryNotificationJob(user.id, params.jobId);
    after(scheduleWorkerWake);
    return Response.json({ job }, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
