import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { registerCalendarWatch } from "@/modules/calendar/watch";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { calendarId } = z.object({ calendarId: z.string().uuid() }).parse(await request.json());
    return Response.json({ channel: await registerCalendarWatch(user.id, calendarId) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
