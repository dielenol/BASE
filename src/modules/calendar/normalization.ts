import type { GoogleCalendarEvent, GoogleEventDateTime } from "@/modules/calendar/types";
import { startOfZonedDay, zonedDateTimeToUtc } from "@/lib/time-zone";

export function googleDateTimeToDate(
  value: GoogleEventDateTime | undefined,
  fallbackTimeZone = "Asia/Seoul",
) {
  if (value?.dateTime) {
    if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(value.dateTime)) return new Date(value.dateTime);
    const [dateKey, time = "00:00:00"] = value.dateTime.split("T");
    return zonedDateTimeToUtc(dateKey, time, value.timeZone ?? fallbackTimeZone);
  }
  if (value?.date) return startOfZonedDay(value.date, value.timeZone ?? fallbackTimeZone);
  return null;
}

export function normalizeGoogleEvent(event: GoogleCalendarEvent, fallbackTimeZone: string) {
  const startsAt = googleDateTimeToDate(event.start, fallbackTimeZone);
  const endsAt = googleDateTimeToDate(event.end, fallbackTimeZone);

  if (!event.id || !startsAt || !endsAt) {
    return null;
  }

  return {
    googleEventId: event.id,
    etag: event.etag ?? null,
    iCalUid: event.iCalUID ?? null,
    recurringEventId: event.recurringEventId ?? null,
    originalStartAt: googleDateTimeToDate(event.originalStartTime, fallbackTimeZone),
    title: event.summary?.trim() || "(제목 없음)",
    description: event.description ?? null,
    location: event.location ?? null,
    startsAt,
    endsAt,
    allDay: Boolean(event.start?.date),
    timeZone: event.start?.timeZone ?? fallbackTimeZone,
    googleStatus: event.status ?? "confirmed",
    htmlLink: event.htmlLink ?? null,
    syncState: "synced" as const,
    syncError: null,
    raw: event as unknown as Record<string, unknown>,
    lastSyncedAt: new Date(),
    deletedAt: null,
    updatedAt: new Date(),
  };
}

export function toGoogleEventBody(input: {
  googleEventId?: string;
  summary: string;
  description?: string | null;
  location?: string | null;
  startsAt: string;
  endsAt: string;
  allDay?: boolean;
  timeZone?: string;
  extendedProperties?: { private?: Record<string, string> };
}) {
  const timeZone = input.timeZone ?? "Asia/Seoul";
  return {
    ...(input.googleEventId ? { id: input.googleEventId } : {}),
    summary: input.summary,
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.location !== undefined ? { location: input.location } : {}),
    start: input.allDay
      ? { date: input.startsAt.slice(0, 10) }
      : { dateTime: input.startsAt, timeZone },
    end: input.allDay
      ? { date: input.endsAt.slice(0, 10) }
      : { dateTime: input.endsAt, timeZone },
    ...(input.extendedProperties ? { extendedProperties: input.extendedProperties } : {}),
  };
}
