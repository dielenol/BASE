export type PlanningMode = "current" | "next";
export type PlanningTask = { id: string; title: string; status: string; durationMinutes: number | null; dueOn: string | null; priority: number; createdAt: Date; parentTaskId: string | null; plannedOn: string | null; projectId: string | null; seriesId: string | null; seriesOccurrenceAt: Date | null };
export type PlanningProposal = { taskId: string; title: string; day: string; startsAt: string; endsAt: string; durationMinutes: number; dueOn: string | null };
export type PlanningSkipped = { taskId: string; title: string; reason: "duration_required" | "already_scheduled" | "hierarchy_overlap" | "no_space" | "future_occurrence" };
export type PlanningPreview = { token: string; expiresAt: string; period: { start: string; end: string; days: string[] }; timeZone: string; proposals: PlanningProposal[]; skipped: PlanningSkipped[] };
export type PlanningApplication = { timeBlockIds: string[]; queued: true; replayed: boolean };
