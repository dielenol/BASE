/** Data-only contracts shared with runners and browser result readers. */
export type AgentTask = {
  id: string;
  title: string;
  status: string;
  priority: number;
  dueOn: string | null;
  plannedOn: string | null;
  durationMinutes: number | null;
  url: string;
};
export type AgentGoal = {
  id: string;
  title: string;
  status: string;
  progressPercent: number;
  dueOn: string | null;
  url: string;
};
export type AgentEvent = { id: string; title: string; startsAt: string; endsAt: string; url: string };
export type AgentFreshness = { complete: boolean; warnings: string[] };
export type TodayContext = {
  asOf: string;
  timeZone: string;
  date: string;
  fingerprint: string;
  freshness: AgentFreshness;
  tasks: AgentTask[];
  goals: AgentGoal[];
  events: AgentEvent[];
};
export type { AgentSource } from "@life-os/db-schema";
export type AgentToolContext = { userId: string; allowedTools?: readonly string[]; runId?: string; generation?: number; workerId?: string };
