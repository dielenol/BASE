import { addDays, differenceInCalendarDays, format, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { getDateKey } from "@/modules/tasks/domain";
import { startOfZonedDay } from "@/lib/time-zone";
export type ReportMode = "weekly" | "monthly";
export function getReportPeriods(mode: ReportMode, now: Date, timeZone: string) {
  const today = getDateKey(now, timeZone);
  const date = parseISO(today);
  const start = format(mode === "weekly" ? startOfWeek(date, { weekStartsOn: 1 }) : startOfMonth(date), "yyyy-MM-dd");
  const days = differenceInCalendarDays(date, parseISO(start)) + 1;
  const endExclusive = format(addDays(date, 1), "yyyy-MM-dd");
  // An immediately preceding interval has exactly the same local-day count,
  // including short months. Display its actual dates rather than a previous-month label.
  const previousStart = format(addDays(parseISO(start), -days), "yyyy-MM-dd");
  const previousEnd = format(addDays(parseISO(start), -1), "yyyy-MM-dd");
  return { mode, timeZone, days, current: { start, end: today, endExclusive }, previous: { start: previousStart, end: previousEnd, endExclusive: start } };
}
export function reportUtcRange(period: { start: string; endExclusive: string }, timeZone: string) {
  return { startsAt: startOfZonedDay(period.start, timeZone), endsAt: startOfZonedDay(period.endExclusive, timeZone) };
}
