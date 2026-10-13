import { describe, expect, it } from "vitest";
import { distinctCompletionDates, effectiveHabitTarget, getHabitWeek } from "./domain";
describe("habit calendar evidence", () => {
  it("uses Monday boundaries in the user's local timezone", () => {
    expect(getHabitWeek(new Date("2026-10-11T15:30:00Z"), "Asia/Seoul")).toEqual({ weekStart: "2026-10-12", nextWeekStart: "2026-10-19" });
  });
  it("counts actual root completion days once and ignores deleted, undone and children", () => {
    const row = { status: "done", parentTaskId: null, deletedAt: null, completedAt: new Date("2026-10-12T16:00:00Z") };
    expect(distinctCompletionDates([row, { ...row, completedAt: new Date("2026-10-13T01:00:00Z") }, { ...row, status: "active" }, { ...row, parentTaskId: "child" }, { ...row, deletedAt: new Date() }, { ...row, completedAt: null }, { ...row, completedAt: new Date("2026-10-19T00:00:00Z") }], "Asia/Seoul", "2026-10-12", "2026-10-19")).toEqual(["2026-10-13"]);
  });
  it("retains this week's target and applies next week's change only at its boundary", () => {
    const targets = [{ weekStart: "2026-10-05", targetDays: 3 }, { weekStart: "2026-10-19", targetDays: 5 }];
    expect(effectiveHabitTarget(targets, "2026-10-12")).toBe(3);
    expect(effectiveHabitTarget(targets, "2026-10-19")).toBe(5);
  });
});
