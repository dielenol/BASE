import { and, eq } from "drizzle-orm";
import { after } from "next/server";

import { getDb } from "@/db/client";
import { externalCalendars } from "@/db/schema";
import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { calendarSelectionSchema } from "@/modules/calendar/schemas";
import { syncCalendar } from "@/modules/calendar/sync";
import {
  registerCalendarWatch,
  stopCalendarWatches,
} from "@/modules/calendar/watch";
import { scheduleWorkerWake } from "@/modules/notifications/wake";

export async function PATCH(
  request: Request,
  context: RouteContext<"/api/v1/calendars/[calendarId]">,
) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const { calendarId } = await context.params;
    const input = calendarSelectionSchema.parse(await request.json());
    const [calendar] = await getDb()
      .update(externalCalendars)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(externalCalendars.id, calendarId), eq(externalCalendars.userId, user.id)))
      .returning();
    if (!calendar) throw new PublicHttpError(404, "CALENDAR_NOT_FOUND", "캘린더를 찾을 수 없습니다.");
    if (calendar.isSelected) {
      after(async () => {
        await Promise.allSettled([
          syncCalendar(user.id, calendar.id),
          registerCalendarWatch(user.id, calendar.id),
        ]);
        await scheduleWorkerWake();
      });
    } else {
      after(async () => {
        try {
          await stopCalendarWatches(user.id, calendar.id);
        } catch {
          // A later reconciliation can safely clean up an expired remote channel.
        }
      });
    }
    return Response.json({ calendar });
  } catch (error) {
    return jsonError(error);
  }
}
