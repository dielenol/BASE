import { addDays } from "date-fns";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { createCalendarEvent } from "@/modules/calendar/mutations";
import { listCalendarEvents } from "@/modules/calendar/repository";
import { calendarEventSchema } from "@/modules/calendar/schemas";
import { getDateKey } from "@/modules/tasks/domain";
import { startOfZonedDay } from "@/lib/time-zone";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const startsAt = from
      ? new Date(from)
      : startOfZonedDay(getDateKey(new Date(), user.timeZone), user.timeZone);
    const endsAt = to ? new Date(to) : addDays(startsAt, 14);
    if (
      Number.isNaN(startsAt.getTime()) ||
      Number.isNaN(endsAt.getTime()) ||
      endsAt <= startsAt
    ) {
      return Response.json({ error: "INVALID_RANGE" }, { status: 400 });
    }
    return Response.json({ events: await listCalendarEvents(user.id, startsAt, endsAt) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const input = calendarEventSchema.parse(await request.json());
    const result = await createCalendarEvent(user.id, input.calendarId, input);
    return Response.json(result, { status: result.queued ? 202 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
