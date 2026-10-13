import { describe, expect, it } from "vitest";
import { buildPlanningProposals, eligiblePlanningTasks, getPlanningPeriod, tasksRelated } from "./domain";
import type { PlanningTask } from "./types";
const now = new Date("2026-10-12T00:00:00Z");
function task(id: string, patch: Partial<PlanningTask> = {}): PlanningTask { return { id, title: id, status: "active", durationMinutes: 30, dueOn: null, priority: 0, createdAt: now, parentTaskId: null, plannedOn: null, projectId: null, seriesId: null, seriesOccurrenceAt: null, ...patch }; }
function plan(tasks: PlanningTask[], patch: Partial<Parameters<typeof buildPlanningProposals>[0]> = {}) {
  return buildPlanningProposals({ tasks, parents: new Map(tasks.map((row) => [row.id, row.parentTaskId])), blockedTaskIds: new Set(), events: [], period: getPlanningPeriod("current", now, "Asia/Seoul"), timeZone: "Asia/Seoul", dayStartTime: "09:00", dayEndTime: "12:00", now, ...patch });
}
describe("weekly planning rules", () => {
  it("excludes tasks from completed, archived, deleted and foreign projects", () => {
    const rows = [task("free"), task("active", { projectId: "active" }), task("completed", { projectId: "completed" }), task("archived", { projectId: "archived" }), task("deleted", { projectId: "deleted" }), task("foreign", { projectId: "foreign" })];
    expect(eligiblePlanningTasks(rows, [{ id: "active", status: "active", deletedAt: null }, { id: "completed", status: "completed", deletedAt: null }, { id: "archived", status: "archived", deletedAt: null }, { id: "deleted", status: "active", deletedAt: now }]).map((row) => row.id)).toEqual(["free", "active"]);
  });
  it("uses this week's remaining local days and next Monday's week", () => {
    expect(getPlanningPeriod("current", new Date("2026-10-13T00:00:00Z"), "Asia/Seoul").days).toEqual(["2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"]);
    expect(getPlanningPeriod("next", now, "Asia/Seoul").start).toBe("2026-10-19");
  });
  it("sorts due dates first, then priority, and never overlaps its own proposals", () => {
    const result = plan([task("later", { priority: 5 }), task("due", { dueOn: "2026-10-12" }), task("priority", { priority: 10 })]);
    expect(result.proposals.map((row) => row.taskId)).toEqual(["due", "priority", "later"]);
    expect(result.proposals[0].endsAt).toBe(result.proposals[1].startsAt);
  });
  it("requires durations and excludes inactive/future recurring work", () => {
    const result = plan([task("unknown", { durationMinutes: null }), task("waiting", { status: "waiting" }), task("future", { seriesOccurrenceAt: new Date("2026-10-19T00:00:00Z") })]);
    expect(result.proposals).toEqual([]);
    expect(result.skipped.map((row) => row.reason)).toEqual(["future_occurrence", "duration_required"]);
  });
  it("does not propose the same branch as a scheduled or newly proposed ancestor", () => {
    const tasks = [task("parent"), task("child", { parentTaskId: "parent" })];
    expect(plan(tasks).proposals).toHaveLength(1);
    expect(plan(tasks, { blockedTaskIds: new Set(["child"]) }).proposals).toHaveLength(0);
    expect(tasksRelated("parent", "child", new Map([["child", "parent"]]))).toBe(true);
  });
  it("blocks all-day events and refuses to split or miss a deadline", () => {
    const result = plan([task("due", { dueOn: "2026-10-12" }), task("long", { durationMinutes: 240 })], { events: [{ id: "all-day", allDay: true, startDate: "2026-10-12", endDate: "2026-10-13", startsAt: "2026-10-11T15:00:00Z", endsAt: "2026-10-12T15:00:00Z" }] });
    expect(result.proposals).toHaveLength(0);
    expect(result.skipped.every((row) => row.reason === "no_space")).toBe(true);
  });
  it("keeps busy events at local clock times across a daylight-saving offset change", () => {
    const springNow = new Date("2026-03-08T11:00:00Z");
    const period = { start: "2026-03-08", end: "2026-03-08", days: ["2026-03-08"] };
    const result = plan([task("morning", { durationMinutes: 60 }), task("after-meeting", { durationMinutes: 60 })], { now: springNow, period, timeZone: "America/New_York", dayStartTime: "08:00", dayEndTime: "12:00", events: [{ id: "meeting", startsAt: "2026-03-08T13:00:00Z", endsAt: "2026-03-08T14:00:00Z" }] });
    expect(result.proposals[0].startsAt).toBe("2026-03-08T12:00:00.000Z");
    expect(result.proposals[1].startsAt).toBe("2026-03-08T14:00:00.000Z");
  });
  it("uses the next free space after a busy event", () => {
    const result = plan([task("work", { durationMinutes: 60 })], { events: [{ id: "meeting", startsAt: "2026-10-12T00:00:00Z", endsAt: "2026-10-12T01:00:00Z" }] });
    expect(result.proposals[0].startsAt).toBe("2026-10-12T01:00:00.000Z");
  });
});
