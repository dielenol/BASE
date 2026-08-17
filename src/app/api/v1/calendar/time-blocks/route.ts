import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createTimeBlock } from "@/modules/calendar/mutations";
import { timeBlockSchema } from "@/modules/calendar/schemas";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = timeBlockSchema.parse(await request.json());
    const result = await createTimeBlock(user.id, input);
    after(scheduleWorkerWake);
    return Response.json(result, { status: result.queued ? 202 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
