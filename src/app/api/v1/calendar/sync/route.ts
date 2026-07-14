import { z } from "zod";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { syncCalendar } from "@/modules/calendar/sync";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = z
      .object({ calendarId: z.string().uuid(), forceFull: z.boolean().default(false) })
      .parse(await request.json());
    return Response.json(await syncCalendar(user.id, input.calendarId, input.forceFull));
  } catch (error) {
    return jsonError(error);
  }
}
