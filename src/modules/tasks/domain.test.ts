import { describe, expect, it } from "vitest";

import {
  canTransitionTask,
  expandSeriesOccurrences,
  getDateKey,
  getUpcomingDateKey,
  taskCompletionPatch,
} from "@/modules/tasks/domain";

describe("task domain", () => {
  it("allows GTD forward transitions and blocks invalid waiting-to-inbox regressions", () => {
    expect(canTransitionTask("inbox", "active")).toBe(true);
    expect(canTransitionTask("active", "waiting")).toBe(true);
    expect(canTransitionTask("waiting", "inbox")).toBe(false);
    expect(canTransitionTask("done", "active")).toBe(true);
    expect(canTransitionTask("active", "active")).toBe(true);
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
});
