import "server-only";

import { randomUUID } from "node:crypto";

import { addMinutes } from "date-fns";
import { and, eq, isNull, lt, or } from "drizzle-orm";

import { getDb } from "@/db/client";
import { externalCalendars } from "@/db/schema";

type CalendarRecord = typeof externalCalendars.$inferSelect;

export type CalendarLeaseResult<T> =
  | { acquired: true; value: T }
  | { acquired: false };

const LEASE_MINUTES = 15;

export async function withCalendarOperationLease<T>(
  calendar: CalendarRecord,
  operation: (lockedCalendar: CalendarRecord) => Promise<T>,
): Promise<CalendarLeaseResult<T>> {
  const db = getDb();
  const now = new Date();
  const token = randomUUID();
  const [lockedCalendar] = await db
    .update(externalCalendars)
    .set({
      operationLeaseToken: token,
      operationLeaseUntil: addMinutes(now, LEASE_MINUTES),
    })
    .where(
      and(
        eq(externalCalendars.id, calendar.id),
        eq(externalCalendars.userId, calendar.userId),
        or(
          isNull(externalCalendars.operationLeaseUntil),
          lt(externalCalendars.operationLeaseUntil, now),
        ),
      ),
    )
    .returning();

  if (!lockedCalendar) {
    return { acquired: false };
  }

  try {
    return { acquired: true, value: await operation(lockedCalendar) };
  } finally {
    await db
      .update(externalCalendars)
      .set({ operationLeaseToken: null, operationLeaseUntil: null })
      .where(
        and(
          eq(externalCalendars.id, calendar.id),
          eq(externalCalendars.operationLeaseToken, token),
        ),
      )
      .catch(() => undefined);
  }
}
