export type HabitSummary = {
  id: string; seriesId: string; title: string; rrule: string; startsOn: string; goalId: string | null; goalTitle: string | null;
  archived: boolean; seriesActive: boolean; targetDays: number; nextTargetDays: number;
  weekStart: string; nextWeekStart: string; completedDates: string[];
  todayTask: { id: string; title: string; done: boolean } | null;
};
export type HabitSeriesOption = { id: string; title: string; rrule: string };
