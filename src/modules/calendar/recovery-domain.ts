import { addDays, format, parseISO } from "date-fns";
import { zonedDateTimeToUtc } from "@/lib/time-zone";
import type { CalendarEventInput } from "@/modules/calendar/types";
export type CalendarRecoveryDraft = { summary: string; description: string; location: string; startDate: string; startTime: string; endDate: string; endTime: string };
function localParts(value: string, timeZone: string) {
  const date = new Date(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date).map((part) => [part.type, part.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
export function calendarRecoveryDraft(input: CalendarEventInput, fallbackTimeZone: string): CalendarRecoveryDraft {
  const timeZone = input.timeZone ?? fallbackTimeZone;
  const dateKey = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : localParts(value, timeZone).date;
  const start = input.allDay ? { date: dateKey(input.startsAt), time: "00:00" } : localParts(input.startsAt, timeZone);
  const end = input.allDay ? { date: format(addDays(parseISO(dateKey(input.endsAt)), -1), "yyyy-MM-dd"), time: "00:00" } : localParts(input.endsAt, input.timeZone ?? fallbackTimeZone);
  return { summary: input.summary, description: input.description ?? "", location: input.location ?? "", startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time };
}
export function calendarRecoveryPayload(input: CalendarEventInput, draft: CalendarRecoveryDraft, fallbackTimeZone: string): CalendarEventInput {
  const timeZone = input.timeZone ?? fallbackTimeZone;
  return { ...input, summary: draft.summary, description: draft.description, location: draft.location, timeZone,
    startsAt: input.allDay ? draft.startDate : zonedDateTimeToUtc(draft.startDate, draft.startTime, timeZone).toISOString(),
    endsAt: input.allDay ? format(addDays(parseISO(draft.endDate), 1), "yyyy-MM-dd") : zonedDateTimeToUtc(draft.endDate, draft.endTime, timeZone).toISOString(),
  };
}
