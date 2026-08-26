import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from "date-fns";

import { startOfZonedDay } from "@/lib/time-zone";
import { getDateKey } from "@/modules/tasks/domain";

export function getWeeklyReviewWeekStart(now: Date, timeZone: string) {
  return format(
    startOfWeek(parseISO(getDateKey(now, timeZone)), { weekStartsOn: 1 }),
    "yyyy-MM-dd",
  );
}

export function getWeeklyReviewPeriod(
  weekStart: string,
  now: Date,
  timeZone: string,
) {
  const weekEnd = format(addDays(parseISO(weekStart), 6), "yyyy-MM-dd");
  const today = getDateKey(now, timeZone);
  const periodEnd = today < weekStart ? weekStart : today > weekEnd ? weekEnd : today;
  return {
    weekStart,
    periodEnd,
    previousStart: format(addDays(parseISO(weekStart), -7), "yyyy-MM-dd"),
    previousEnd: format(addDays(parseISO(periodEnd), -7), "yyyy-MM-dd"),
  };
}

export function getWeeklyReviewUtcRange(
  periodStart: string,
  periodEnd: string,
  timeZone: string,
) {
  const exclusiveEnd = format(addDays(parseISO(periodEnd), 1), "yyyy-MM-dd");
  return {
    startsAt: startOfZonedDay(periodStart, timeZone),
    endsAt: startOfZonedDay(exclusiveEnd, timeZone),
  };
}

export function listReviewDateKeys(periodStart: string, periodEnd: string) {
  const count = differenceInCalendarDays(parseISO(periodEnd), parseISO(periodStart));
  return Array.from({ length: Math.max(0, count) + 1 }, (_, index) =>
    format(addDays(parseISO(periodStart), index), "yyyy-MM-dd"));
}

export function sumOverlappingMinutes(
  intervals: ReadonlyArray<{ startsAt: Date | string; endsAt: Date | string }>,
  range: { startsAt: Date; endsAt: Date },
) {
  return Math.round(intervals.reduce((sum, interval) => {
    const startsAt = Math.max(new Date(interval.startsAt).getTime(), range.startsAt.getTime());
    const endsAt = Math.min(new Date(interval.endsAt).getTime(), range.endsAt.getTime());
    return sum + Math.max(0, endsAt - startsAt) / 60_000;
  }, 0));
}

export function getExpenseComparison(expense: number, previousExpense: number) {
  const expenseDelta = expense - previousExpense;
  return {
    expenseDelta,
    expenseChangeRate: previousExpense > 0 ? expenseDelta / previousExpense : null,
  };
}
