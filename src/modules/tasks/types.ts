import type { ProjectIconName } from "@/modules/tasks/project-icons";

export type TaskStatus = "inbox" | "active" | "waiting" | "someday" | "done" | "canceled";

export type TaskSummary = {
  id: string;
  title: string;
  notes: string | null;
  status: TaskStatus;
  priority: number;
  plannedOn: string | null;
  dueOn: string | null;
  durationMinutes: number | null;
  waitingFor: string | null;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  areaId: string | null;
  areaName: string | null;
  parentTaskId: string | null;
  seriesId: string | null;
  seriesOccurrenceAt: Date | string | null;
  recurrenceSchedule: string | null;
  carryoverDays: number;
  position: number;
  completedAt: Date | string | null;
  deletedAt: Date | string | null;
  createdAt: Date | string;
};

export type TaskDetail = TaskSummary & {
  tags: Array<{ id: string; name: string; color: string }>;
  children: TaskDetailChild[];
  parent: { id: string; title: string } | null;
  series: {
    id: string;
    title: string;
    rrule: string;
    timeZone: string;
    startsAt: Date | string;
    nextOccurrenceAt: Date | string | null;
    taskTemplate: Record<string, unknown>;
    isActive: boolean;
  } | null;
};

export type TaskDetailChild = TaskSummary & {
  children: TaskDetailChild[];
};

export type TodayTaskSummary = TaskSummary & {
  children: TaskDetailChild[];
};

export type TaskEditorOptions = {
  projects: TaskProjectOption[];
  areas: Array<{ id: string; name: string; color: string }>;
  tags: Array<{ id: string; name: string; color: string }>;
  parentCandidates: TaskParentCandidate[];
};

export type TaskProjectOption = {
  id: string;
  name: string;
};

export type TaskParentCandidate = {
  id: string;
  title: string;
  parentTaskId: string | null;
};

export type TaskEditorPayload = {
  task: TaskDetail;
  timeZone: string;
  options: TaskEditorOptions;
};

export type ProjectSummary = {
  id: string;
  name: string;
  description: string | null;
  status: "active" | "on_hold" | "completed" | "archived";
  color: string;
  icon: ProjectIconName;
  dueOn: string | null;
  areaId: string | null;
  areaName: string | null;
  lastReviewedAt: Date | string | null;
  reviewIntervalDays: number;
  createdAt: Date | string;
  completedTaskCount: number;
  totalTaskCount: number;
  openTaskCount: number;
  nextActionCount?: number;
};
