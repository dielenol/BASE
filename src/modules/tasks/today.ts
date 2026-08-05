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
): TodayCapacity {
  const scheduled = new Set(scheduledTaskIds);
  const unscheduledTasks = tasks.filter(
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
