import "server-only";
import { and, asc, eq, gte, isNull, lt, lte } from "drizzle-orm";
import { getDb } from "@/db/client";
import { learningStudySessions, projects, tasks } from "@/db/schema";
import { formatCurrency, getEntryAggregationStatus, getOccurrences } from "@/modules/ledger/domain";
import { readLedgerPeriodState } from "@/modules/ledger/repository";
import { readHabitCompletions } from "@/modules/habits/repository";
import { getReportPeriods, reportUtcRange, type ReportMode } from "./domain";
import type { PeriodReport, ProgressReport } from "./types";

export async function getProgressReport(userId: string, timeZone: string, mode: ReportMode, now = new Date()): Promise<ProgressReport> {
  const period = getReportPeriods(mode, now, timeZone);
  const ledger = await readLedgerPeriodState(userId, { startDate: period.previous.start, endDate: period.current.end }, { includeImportReview: false, includeClassificationSuggestions: false });
  async function readPeriod(dates: typeof period.current): Promise<PeriodReport> {
    const range = reportUtcRange(dates, timeZone);
    const [taskRows, projectRows, completedProjectRows, studyRows, habitCompletions] = await Promise.all([
      getDb().select({ id: tasks.id, title: tasks.title, durationMinutes: tasks.durationMinutes, projectId: tasks.projectId }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.status, "done"), isNull(tasks.parentTaskId), isNull(tasks.deletedAt), gte(tasks.completedAt, range.startsAt), lt(tasks.completedAt, range.endsAt))).orderBy(asc(tasks.completedAt)),
      getDb().select({ id: projects.id, name: projects.name }).from(projects).innerJoin(tasks, and(eq(tasks.projectId, projects.id), eq(tasks.userId, userId), eq(tasks.status, "done"), isNull(tasks.parentTaskId), isNull(tasks.deletedAt), gte(tasks.completedAt, range.startsAt), lt(tasks.completedAt, range.endsAt))).where(and(eq(projects.userId, userId), isNull(projects.deletedAt))).groupBy(projects.id),
      getDb().select({ id: projects.id, name: projects.name }).from(projects).where(and(eq(projects.userId, userId), eq(projects.status, "completed"), isNull(projects.deletedAt), gte(projects.completedAt, range.startsAt), lt(projects.completedAt, range.endsAt))),
      getDb().select({ id: learningStudySessions.id, studiedOn: learningStudySessions.studiedOn, durationMinutes: learningStudySessions.durationMinutes, note: learningStudySessions.note }).from(learningStudySessions).where(and(eq(learningStudySessions.userId, userId), gte(learningStudySessions.studiedOn, dates.start), lte(learningStudySessions.studiedOn, dates.end))).orderBy(asc(learningStudySessions.studiedOn)),
      readHabitCompletions(userId, timeZone, dates.start, dates.endExclusive),
    ]);
    const included = getOccurrences(ledger.entries, dates.start, dates.end, ledger.creditCards).filter((entry) => getEntryAggregationStatus(entry) === "included");
    const projectSources = new Map([...projectRows, ...completedProjectRows].map((row) => [row.id, row]));
    return {
      metrics: {
        completedTasks: taskRows.length, estimatedTaskMinutes: taskRows.reduce((sum, task) => sum + (task.durationMinutes ?? 0), 0), unestimatedTasks: taskRows.filter((task) => task.durationMinutes === null).length,
        progressedProjects: projectRows.length, completedProjects: completedProjectRows.length,
        studyMinutes: studyRows.reduce((sum, row) => sum + row.durationMinutes, 0), habitDays: habitCompletions.length,
        income: included.filter((entry) => entry.kind === "income").reduce((sum, entry) => sum + entry.amount, 0), expense: included.filter((entry) => entry.kind === "expense").reduce((sum, entry) => sum + entry.amount, 0),
      },
      availability: {
        completedTasks: taskRows.length > 0, estimatedTaskMinutes: taskRows.some((task) => task.durationMinutes !== null), unestimatedTasks: taskRows.length > 0,
        progressedProjects: projectSources.size > 0, completedProjects: projectSources.size > 0,
        studyMinutes: studyRows.length > 0, habitDays: habitCompletions.length > 0,
        income: included.some((entry) => entry.kind === "income" || entry.kind === "expense"), expense: included.some((entry) => entry.kind === "income" || entry.kind === "expense"),
      },
      sources: {
        tasks: taskRows.map((row) => ({ id: row.id, title: row.title, href: `/tasks?view=completed&taskId=${row.id}`, detail: row.durationMinutes === null ? "예상 시간 미입력" : `예상 ${row.durationMinutes}분` })),
        projects: [...projectSources.values()].map((row) => ({ id: row.id, title: row.name, href: `/projects/${row.id}`, detail: completedProjectRows.some((project) => project.id === row.id) ? "완료한 프로젝트" : "완료 작업이 있는 프로젝트" })),
        habits: habitCompletions.map((row) => ({ id: `${row.habitId}:${row.day}`, title: row.title, href: `/tasks?view=completed&taskId=${row.taskId}`, detail: `실제 완료일 ${row.day}` })),
        ledger: included.filter((entry) => entry.kind === "income" || entry.kind === "expense").map((entry) => ({ id: `${entry.sourceId}:${entry.occurrenceDate}`, title: entry.title, href: `/ledger?entryId=${encodeURIComponent(entry.sourceId)}&periodStart=${dates.start}&periodEnd=${dates.end}`, detail: `${entry.occurrenceDate} · ${entry.kind === "income" ? "수입" : "지출"} ${formatCurrency(entry.amount)}` })),
        study: studyRows.map((row) => ({ id: row.id, title: row.note || "학습 기록", href: "/learning#study-history", detail: `${row.studiedOn} · 실제 ${row.durationMinutes}분` })),
      },
    };
  }
  const [current, previous] = await Promise.all([readPeriod(period.current), readPeriod(period.previous)]);
  return { period, current, previous };
}
