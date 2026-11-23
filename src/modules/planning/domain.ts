import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from "date-fns";
import { getZonedDateTimeParts } from "@/lib/date-formatters";
import { startOfZonedDay } from "@/lib/time-zone";
import { getDateKey } from "@/modules/tasks/domain";
import { buildFreeTimeSlots, eventOccursOnDay, getRemainingPlanningWindow } from "@/modules/calendar/layout";
import type { PlanningMode, PlanningProposal, PlanningSkipped, PlanningTask } from "./types";
type Interval = { id: string; startsAt: Date | string; endsAt: Date | string; allDay?: boolean; startDate?: string | null; endDate?: string | null };
export function getPlanningPeriod(mode: PlanningMode, now: Date, timeZone: string) {
  const today = getDateKey(now, timeZone);
  const monday = format(startOfWeek(parseISO(today), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const start = mode === "next" ? format(addDays(parseISO(monday), 7), "yyyy-MM-dd") : today;
  const end = format(addDays(parseISO(monday), mode === "next" ? 13 : 6), "yyyy-MM-dd");
  const days: string[] = [];
  for (let day = start; day <= end; day = format(addDays(parseISO(day), 1), "yyyy-MM-dd")) days.push(day);
  return { start, end, days };
}
export function tasksRelated(left: string, right: string, parents: ReadonlyMap<string, string | null>) {
  function ancestor(from: string, target: string) {
    const visited = new Set<string>();
    for (let id: string | null | undefined = from; id && !visited.has(id); id = parents.get(id)) {
      if (id === target) return true;
      visited.add(id);
    }
    return false;
  }
  return ancestor(left, right) || ancestor(right, left);
}
export function buildPlanningProposals(input: { tasks: PlanningTask[]; parents: ReadonlyMap<string, string | null>; blockedTaskIds: Set<string>; events: Interval[]; period: ReturnType<typeof getPlanningPeriod>; timeZone: string; dayStartTime: string; dayEndTime: string; now: Date }) {
  const proposals: PlanningProposal[] = [];
  const skipped: PlanningSkipped[] = [];
  const occupied = [...input.events];
  const candidates = input.tasks.filter((task) => task.status === "active").sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || b.priority - a.priority || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  for (const task of candidates) {
    let reason: PlanningSkipped["reason"] | null = null;
    if (input.blockedTaskIds.has(task.id)) reason = "already_scheduled";
    else if ([...input.blockedTaskIds, ...proposals.map((proposal) => proposal.taskId)].some((id) => tasksRelated(task.id, id, input.parents))) reason = "hierarchy_overlap";
    else if (!task.durationMinutes || task.durationMinutes < 1) reason = "duration_required";
    else if (task.seriesOccurrenceAt && getDateKey(task.seriesOccurrenceAt, input.timeZone) > input.period.end) reason = "future_occurrence";
    if (reason) { skipped.push({ taskId: task.id, title: task.title, reason }); continue; }
    for (const day of input.period.days) {
      // Do not move tasks beyond their deadline, or before an existing plan/recurrence date.
      if (task.dueOn && day > task.dueOn) continue;
      if (task.plannedOn && day < task.plannedOn) continue;
      if (task.seriesOccurrenceAt && day < getDateKey(task.seriesOccurrenceAt, input.timeZone)) continue;
      if (occupied.some((event) => event.allDay && eventOccursOnDay(event, day, input.timeZone))) continue;
      const window = getRemainingPlanningWindow(day, input.timeZone, input.dayStartTime, input.dayEndTime, input.now);
      // The shared layout helper measures elapsed UTC minutes from midnight.
      // Normalize its input to wall-clock minutes before converting slots back to
      // real instants; otherwise an offset change shifts busy events by an hour.
      const normalized = occupied.map((event) => ({ ...event,
        startsAt: wallClockIntervalInstant(event.startsAt, day, input.timeZone),
        endsAt: wallClockIntervalInstant(event.endsAt, day, input.timeZone),
      }));
      const gaps = buildFreeTimeSlots(normalized, day, input.timeZone, window.startMinute, window.endMinute, 1);
      let placement: { startsAt: string; endsAt: string } | null = null;
      for (const gap of gaps) {
        let start = new Date(gap.startsAt).getTime();
        const limit = new Date(gap.endsAt).getTime();
        while (start + task.durationMinutes! * 60_000 <= limit) {
          const end = start + task.durationMinutes! * 60_000;
          const conflicts = occupied.filter((event) => !event.allDay && new Date(event.startsAt).getTime() < end && new Date(event.endsAt).getTime() > start);
          if (!conflicts.length) { placement = { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() }; break; }
          start = Math.max(...conflicts.map((event) => new Date(event.endsAt).getTime()));
        }
        if (placement) break;
      }
      if (!placement) continue;
      const { startsAt, endsAt } = placement;
      proposals.push({ taskId: task.id, title: task.title, day, startsAt, endsAt, durationMinutes: task.durationMinutes!, dueOn: task.dueOn });
      occupied.push({ id: `proposal-${task.id}`, startsAt, endsAt });
      break;
    }
    if (!proposals.some((proposal) => proposal.taskId === task.id)) skipped.push({ taskId: task.id, title: task.title, reason: "no_space" });
    if (proposals.length >= 100) break;
  }
  return { proposals, skipped };
}
export function planningUtcRange(period: { start: string; end: string }, timeZone: string) {
  return { startsAt: startOfZonedDay(period.start, timeZone), endsAt: startOfZonedDay(format(addDays(parseISO(period.end), 1), "yyyy-MM-dd"), timeZone) };
}

export function eligiblePlanningTasks(tasks: PlanningTask[], projects: ReadonlyArray<{ id: string; status: string; deletedAt: Date | null }>) {
  const eligibleProjectIds = new Set(projects
    .filter((project) => !project.deletedAt && project.status !== "completed" && project.status !== "archived")
    .map((project) => project.id));
  return tasks.filter((task) => !task.projectId || eligibleProjectIds.has(task.projectId));
}

function wallClockIntervalInstant(value: Date | string, day: string, timeZone: string) {
  const instant = new Date(value);
  const parts = getZonedDateTimeParts(instant, timeZone);
  const part = (name: string) => Number(parts.find((item) => item.type === name)!.value);
  const minutes = differenceInCalendarDays(parseISO(getDateKey(instant, timeZone)), parseISO(day)) * 1440 + part("hour") * 60 + part("minute") + part("second") / 60;
  return new Date(startOfZonedDay(day, timeZone).getTime() + minutes * 60_000);
}
