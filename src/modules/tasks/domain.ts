import { addDays } from "date-fns";

import type { CreateTaskInput } from "@/modules/tasks/schemas";

type TaskStatus = CreateTaskInput["status"];

const transitions: Record<TaskStatus, readonly TaskStatus[]> = {
  inbox: ["active", "waiting", "someday", "done", "canceled"],
  active: ["inbox", "waiting", "someday", "done", "canceled"],
  waiting: ["active", "someday", "done", "canceled"],
  someday: ["active", "done", "canceled"],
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

export function getProjectTaskPresentation(project: {
  status: string;
  completedTaskCount: number;
  totalTaskCount: number;
  openTaskCount: number;
}) {
  const completionInherited = project.status === "completed";
  return {
    completionInherited,
    completedTaskCount: completionInherited
      ? project.totalTaskCount
      : project.completedTaskCount,
    openTaskCount: completionInherited ? 0 : project.openTaskCount,
    progress: completionInherited
      ? 1
      : project.totalTaskCount > 0
        ? project.completedTaskCount / project.totalTaskCount
        : 0,
  };
}
