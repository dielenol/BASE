import type { getReportPeriods } from "./domain";
export type ReportMetrics = { completedTasks: number; estimatedTaskMinutes: number; unestimatedTasks: number; progressedProjects: number; completedProjects: number; studyMinutes: number; habitDays: number; income: number; expense: number };
export type ReportSource = { id: string; title: string; href: string; detail: string };
export type PeriodReport = { metrics: ReportMetrics; availability: Record<keyof ReportMetrics, boolean>; sources: { tasks: ReportSource[]; projects: ReportSource[]; study: ReportSource[]; habits: ReportSource[]; ledger: ReportSource[] } };
export type ProgressReport = { period: ReturnType<typeof getReportPeriods>; current: PeriodReport; previous: PeriodReport };
