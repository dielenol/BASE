import { after } from "next/server";

import { assertSameOrigin, jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { listCalendars } from "@/modules/calendar/repository";
import { discoverCalendars, reconcileStaleCalendars } from "@/modules/calendar/sync";
import { ensureSelectedCalendarWatches } from "@/modules/calendar/watch";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function GET() {
  try {
    const user = await requireUser();
    return Response.json({ calendars: await listCalendars(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    await discoverCalendars(user.id);
    after(async () => {
      await Promise.allSettled([
        reconcileStaleCalendars(user.id, 0),
        ensureSelectedCalendarWatches(user.id),
      ]);
      await scheduleWorkerWake();
    });
    return Response.json({ calendars: await listCalendars(user.id) });
  } catch (error) {
    return jsonError(error);
  }
}
