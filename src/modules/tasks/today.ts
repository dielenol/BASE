export type TodayHiddenDemand = { id: string; status: string; durationMinutes: number | null };

export type TodayCapacity = {
  plannedMinutes: number;
  unestimatedCount: number;
  remainingMinutes: number;
};

export function summarizeTodayCapacity(
  tasks: Array<{
    id: string;
    status: string;
    durationMinutes: number | null;
  }>,
  scheduledTaskIds: Iterable<string>,
  busyMinutes: number,
  workMinutes: number,
  hiddenDemand: TodayHiddenDemand[] = [],
): TodayCapacity {
  const scheduled = new Set(scheduledTaskIds);
  const visibleIds = new Set(tasks.map((task) => task.id));
  const unscheduledTasks = [...tasks, ...hiddenDemand.filter((task) => !visibleIds.has(task.id))].filter(
    (task) => task.status !== "done" && !scheduled.has(task.id),
  );
  const plannedMinutes = unscheduledTasks.reduce(
    (sum, task) => sum + (task.durationMinutes ?? 0),
    0,
  );

  return {
    plannedMinutes,
    unestimatedCount: unscheduledTasks.filter((task) => !task.durationMinutes).length,
    remainingMinutes: workMinutes - busyMinutes - plannedMinutes,
  };
}
