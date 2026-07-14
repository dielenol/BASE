import { addDays } from "date-fns";
import { rrulestr } from "rrule";

import type { CreateTaskInput } from "@/modules/tasks/schemas";

type TaskStatus = CreateTaskInput["status"];

const transitions: Record<TaskStatus, readonly TaskStatus[]> = {
  inbox: ["active", "waiting", "someday", "done", "canceled"],
  active: ["inbox", "waiting", "someday", "done", "canceled"],
  waiting: ["active", "someday", "done", "canceled"],
  someday: ["active", "canceled"],
  done: ["active"],
  canceled: ["active"],
};

export function canTransitionTask(from: TaskStatus, to: TaskStatus) {
  return from === to || transitions[from].includes(to);
}

export function taskCompletionPatch(status: TaskStatus, now = new Date()) {
  return {
    status,
    completedAt: status === "done" ? now : null,
    canceledAt: status === "canceled" ? now : null,
    updatedAt: now,
  } as const;
}

export function getDateKey(date = new Date(), timeZone = "Asia/Seoul") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getUpcomingDateKey(date = new Date(), days = 7, timeZone = "Asia/Seoul") {
  return getDateKey(addDays(date, days), timeZone);
}

export function getProjectNextReviewAt(
  lastReviewedAt: Date | string | null,
  reviewIntervalDays: number,
  createdAt: Date | string,
) {
  const base = new Date(lastReviewedAt ?? createdAt);
  return addDays(base, Math.max(1, Math.round(reviewIntervalDays)));
}

export function isProjectReviewDue(
  project: {
    lastReviewedAt: Date | string | null;
    reviewIntervalDays: number;
    createdAt: Date | string;
    status: string;
  },
  now = new Date(),
) {
  return (
    (project.status === "active" || project.status === "on_hold") &&
    getProjectNextReviewAt(
      project.lastReviewedAt,
      project.reviewIntervalDays,
      project.createdAt,
    ) <= now
  );
}

export function expandSeriesOccurrences(input: {
  rrule: string;
  startsAt: Date;
  after: Date;
  through: Date;
}) {
  const rule = rrulestr(input.rrule, { dtstart: input.startsAt });
  return rule.between(input.after, input.through, true);
}
