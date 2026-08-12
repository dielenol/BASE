import { describe, expect, it } from "vitest";

import {
  canTransitionTask,
  getDateKey,
  getProjectNextReviewAt,
  getProjectTaskPresentation,
  getUpcomingDateKey,
  isProjectReviewDue,
  taskCompletionPatch,
} from "@/modules/tasks/domain";
import { expandSeriesOccurrences } from "@/modules/tasks/recurrence-rule";

describe("task domain", () => {
  it("allows GTD forward transitions and blocks invalid waiting-to-inbox regressions", () => {
    expect(canTransitionTask("inbox", "active")).toBe(true);
    expect(canTransitionTask("active", "waiting")).toBe(true);
    expect(canTransitionTask("waiting", "inbox")).toBe(false);
    expect(canTransitionTask("someday", "done")).toBe(true);
    expect(canTransitionTask("done", "active")).toBe(true);
    expect(canTransitionTask("active", "active")).toBe(true);
  });

  it("presents every task as complete while preserving completed project data", () => {
    const project = {
      status: "completed",
      completedTaskCount: 1,
      totalTaskCount: 2,
      openTaskCount: 1,
    };

    expect(getProjectTaskPresentation(project)).toEqual({
      completionInherited: true,
      completedTaskCount: 2,
      openTaskCount: 0,
      progress: 1,
    });
    expect(project).toEqual({
      status: "completed",
      completedTaskCount: 1,
      totalTaskCount: 2,
      openTaskCount: 1,
    });
  });

  it("records completion and clears cancellation independently", () => {
    const now = new Date("2026-07-14T01:00:00.000Z");
    expect(taskCompletionPatch("done", now)).toMatchObject({
      status: "done",
      completedAt: now,
      canceledAt: null,
    });
  });

  it("generates independent recurring occurrences", () => {
    const occurrences = expandSeriesOccurrences({
      rrule: "FREQ=DAILY;COUNT=3",
      startsAt: new Date("2026-07-14T00:00:00.000Z"),
      after: new Date("2026-07-13T23:59:59.999Z"),
      through: new Date("2026-07-20T00:00:00.000Z"),
    });
    expect(occurrences.map((date) => date.toISOString())).toEqual([
      "2026-07-14T00:00:00.000Z",
      "2026-07-15T00:00:00.000Z",
      "2026-07-16T00:00:00.000Z",
    ]);
  });

  it("uses Asia/Seoul when creating date keys", () => {
    expect(getDateKey(new Date("2026-07-13T16:00:00.000Z"))).toBe("2026-07-14");
    expect(getUpcomingDateKey(new Date("2026-07-13T16:00:00.000Z"), 7)).toBe("2026-07-21");
  });

  it("calculates project review due dates from the last review or creation", () => {
    expect(
      getProjectNextReviewAt(null, 7, "2026-07-01T00:00:00.000Z").toISOString(),
    ).toBe("2026-07-08T00:00:00.000Z");
    expect(
      getProjectNextReviewAt("2026-07-10T00:00:00.000Z", 0, "2026-07-01").toISOString(),
    ).toBe("2026-07-11T00:00:00.000Z");
  });

  it("only marks active or held projects due for review", () => {
    const project = {
      lastReviewedAt: "2026-07-01T00:00:00.000Z",
      reviewIntervalDays: 7,
      createdAt: "2026-06-01T00:00:00.000Z",
      status: "active",
    };
    expect(isProjectReviewDue(project, new Date("2026-07-08T00:00:00.000Z"))).toBe(true);
    expect(isProjectReviewDue(project, new Date("2026-07-07T23:59:59.999Z"))).toBe(false);
    expect(isProjectReviewDue({ ...project, status: "completed" }, new Date("2026-07-20"))).toBe(false);
    expect(isProjectReviewDue({ ...project, status: "on_hold" }, new Date("2026-07-20"))).toBe(true);
  });
});
