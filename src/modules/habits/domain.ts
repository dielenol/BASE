import { addDays, format, parseISO, startOfWeek } from "date-fns";
import { getDateKey } from "@/modules/tasks/domain";
export function getHabitWeek(now: Date, timeZone: string) {
  const weekStart = format(startOfWeek(parseISO(getDateKey(now, timeZone)), { weekStartsOn: 1 }), "yyyy-MM-dd");
  return { weekStart, nextWeekStart: format(addDays(parseISO(weekStart), 7), "yyyy-MM-dd") };
}
export function distinctCompletionDates(rows: ReadonlyArray<{ status: string; parentTaskId: string | null; deletedAt: Date | null; completedAt: Date | null }>, timeZone: string, start: string, exclusiveEnd: string) {
  return [...new Set(rows.filter((row) => row.status === "done" && !row.parentTaskId && !row.deletedAt && row.completedAt)
    .map((row) => getDateKey(row.completedAt!, timeZone)).filter((day) => day >= start && day < exclusiveEnd))].sort();
}
export function effectiveHabitTarget(rows: ReadonlyArray<{ weekStart: string; targetDays: number }>, weekStart: string) {
  return rows.filter((row) => row.weekStart <= weekStart).sort((a, b) => b.weekStart.localeCompare(a.weekStart))[0]?.targetDays ?? 3;
}
