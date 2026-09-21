import { addDays, format, parseISO } from "date-fns";

import { zonedDateTimeToUtc } from "@/lib/time-zone";

type CalendarInterval = {
  id: string;
  startsAt: Date | string;
  endsAt: Date | string;
  allDay?: boolean;
  startDate?: string | null;
  endDate?: string | null;
};

export type PositionedCalendarEvent = {
  id: string;
  topMinutes: number;
  durationMinutes: number;
  column: number;
  columnCount: number;
};

export type FreeTimeSlot = {
  startsAt: string;
  endsAt: string;
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
};

export function getRemainingPlanningWindow(
  day: string,
  timeZone: string,
  startTime = "08:00",
  endTime = "20:00",
  now = new Date(),
) {
  const toMinute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  const configuredStart = toMinute(startTime);
  const endMinute = toMinute(endTime);
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const part = (name: string) => parts.find((item) => item.type === name)!.value;
  const nowDay = `${part("year")}-${part("month")}-${part("day")}`;
  const nowMinute = Number(part("hour")) * 60 + Number(part("minute")) + (Number(part("second")) + now.getMilliseconds() / 1000) / 60;
  const earliest = nowDay < day ? configuredStart : nowDay > day ? endMinute : Math.ceil(nowMinute / 5) * 5;
  const startMinute = Math.min(endMinute, Math.max(configuredStart, earliest));
  const workMinutes = Math.max(0, (minuteToDate(day, endMinute, timeZone).getTime() - minuteToDate(day, startMinute, timeZone).getTime()) / 60_000);
  return { startMinute, endMinute, workMinutes };
}

export function layoutDayEvents(
  events: readonly CalendarInterval[],
  day: string,
  timeZone: string,
  startMinute = 6 * 60,
  endMinute = 24 * 60,
): PositionedCalendarEvent[] {
  const intervals = getDayIntervals(events, day, timeZone, startMinute, endMinute);
  const result: PositionedCalendarEvent[] = [];
  let cluster: typeof intervals = [];
  let clusterEnd = -1;

  function flushCluster() {
    if (cluster.length === 0) return;
    const columnEnds: number[] = [];
    const assigned = cluster.map((event) => {
      let column = columnEnds.findIndex((end) => end <= event.startMinute);
      if (column < 0) column = columnEnds.length;
      columnEnds[column] = event.endMinute;
      return { ...event, column };
    });
    const columnCount = Math.max(1, columnEnds.length);
    result.push(
      ...assigned.map((event) => ({
        id: event.id,
        topMinutes: event.startMinute - startMinute,
        durationMinutes: event.endMinute - event.startMinute,
        column: event.column,
        columnCount,
      })),
    );
    cluster = [];
    clusterEnd = -1;
  }

  for (const interval of intervals) {
    if (cluster.length > 0 && interval.startMinute >= clusterEnd) flushCluster();
    cluster.push(interval);
    clusterEnd = Math.max(clusterEnd, interval.endMinute);
  }
  flushCluster();
  return result;
}

export function getBusyMinutes(
  events: readonly CalendarInterval[],
  day: string,
  timeZone: string,
  startMinute = 8 * 60,
  endMinute = 20 * 60,
) {
  const rangeStart = minuteToDate(day, startMinute, timeZone).getTime() / 60_000;
  const rangeEnd = minuteToDate(day, endMinute, timeZone).getTime() / 60_000;
  const intervals = events
    .filter((event) => !event.allDay)
    .flatMap((event) => {
      const eventStart = new Date(event.startsAt).getTime() / 60_000;
      const eventEnd = new Date(event.endsAt).getTime() / 60_000;
      const clampedStart = Math.max(rangeStart, eventStart);
      const clampedEnd = Math.min(rangeEnd, eventEnd);
      return clampedEnd > clampedStart
        ? [{ startMinute: clampedStart, endMinute: clampedEnd }]
        : [];
    })
    .sort((left, right) => left.startMinute - right.startMinute || left.endMinute - right.endMinute);
  return mergeIntervals(intervals).reduce(
    (sum, interval) => sum + interval.endMinute - interval.startMinute,
    0,
  );
}

export function buildFreeTimeSlots(
  events: readonly CalendarInterval[],
  day: string,
  timeZone: string,
  startMinute = 8 * 60,
  endMinute = 20 * 60,
  minimumMinutes = 30,
): FreeTimeSlot[] {
  const busy = mergeIntervals(getDayIntervals(events, day, timeZone, startMinute, endMinute));
  const gaps: Array<{ startMinute: number; endMinute: number }> = [];
  let cursor = startMinute;
  for (const interval of busy) {
    if (interval.startMinute > cursor) gaps.push({ startMinute: cursor, endMinute: interval.startMinute });
    cursor = Math.max(cursor, interval.endMinute);
  }
  if (cursor < endMinute) gaps.push({ startMinute: cursor, endMinute });

  return gaps
    .filter((gap) => gap.endMinute - gap.startMinute >= minimumMinutes)
    .map((gap) => ({
      ...gap,
      startsAt: minuteToIso(day, gap.startMinute, timeZone),
      endsAt: minuteToIso(day, gap.endMinute, timeZone),
      durationMinutes: gap.endMinute - gap.startMinute,
    }));
}

export function eventOccursOnDay(
  event: Pick<CalendarInterval, "startsAt" | "endsAt" | "startDate" | "endDate">,
  day: string,
  timeZone: string,
) {
  if (event.startDate && event.endDate) {
    return event.startDate <= day && event.endDate > day;
  }
  const start = zonedDateTimeToUtc(day, "00:00:00", timeZone);
  const nextDay = format(addDays(parseISO(day), 1), "yyyy-MM-dd");
  const end = zonedDateTimeToUtc(nextDay, "00:00:00", timeZone);
  return new Date(event.startsAt) < end && new Date(event.endsAt) > start;
}

function getDayIntervals(
  events: readonly CalendarInterval[],
  day: string,
  timeZone: string,
  startMinute: number,
  endMinute: number,
) {
  const dayStart = zonedDateTimeToUtc(day, "00:00:00", timeZone);
  return events
    .filter((event) => !event.allDay && eventOccursOnDay(event, day, timeZone))
    .flatMap((event) => {
      const rawStart = (new Date(event.startsAt).getTime() - dayStart.getTime()) / 60_000;
      const rawEnd = (new Date(event.endsAt).getTime() - dayStart.getTime()) / 60_000;
      const clampedStart = Math.max(startMinute, rawStart);
      const clampedEnd = Math.min(endMinute, rawEnd);
      return clampedEnd > clampedStart
        ? [{ id: event.id, startMinute: clampedStart, endMinute: clampedEnd }]
        : [];
    })
    .sort((left, right) => left.startMinute - right.startMinute || left.endMinute - right.endMinute);
}

function mergeIntervals<T extends { startMinute: number; endMinute: number }>(intervals: readonly T[]) {
  const merged: Array<{ startMinute: number; endMinute: number }> = [];
  for (const interval of intervals) {
    const previous = merged.at(-1);
    if (!previous || interval.startMinute > previous.endMinute) {
      merged.push({ startMinute: interval.startMinute, endMinute: interval.endMinute });
    } else {
      previous.endMinute = Math.max(previous.endMinute, interval.endMinute);
    }
  }
  return merged;
}

function minuteToIso(day: string, minute: number, timeZone: string) {
  return minuteToDate(day, minute, timeZone).toISOString();
}

function minuteToDate(day: string, minute: number, timeZone: string) {
  const hour = Math.floor(minute / 60);
  const remainder = minute % 60;
  if (hour < 24) {
    return zonedDateTimeToUtc(
      day,
      `${String(hour).padStart(2, "0")}:${String(remainder).padStart(2, "0")}:00`,
      timeZone,
    );
  }
  const nextDay = format(addDays(parseISO(day), 1), "yyyy-MM-dd");
  return zonedDateTimeToUtc(nextDay, "00:00:00", timeZone);
}
