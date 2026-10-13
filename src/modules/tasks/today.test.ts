import { describe, expect, it } from "vitest";

import { summarizeTodayCapacity } from "@/modules/tasks/today";

describe("Today capacity", () => {
  it("does not count a scheduled task estimate twice", () => {
    expect(summarizeTodayCapacity(
      [
        { id: "scheduled", status: "active", durationMinutes: 60 },
        { id: "open", status: "active", durationMinutes: 30 },
        { id: "unknown", status: "active", durationMinutes: null },
      ],
      ["scheduled"],
      60,
      720,
    )).toEqual({
      plannedMinutes: 30,
      unestimatedCount: 1,
      remainingMinutes: 630,
    });
  });
});

it("counts hidden demand beyond the visible limit while excluding scheduled IDs", () => {
  expect(summarizeTodayCapacity(
    [{ id: "visible", status: "active", durationMinutes: 10 }], ["hidden-scheduled"], 60, 120,
    [
      { id: "hidden-scheduled", status: "active", durationMinutes: 60 },
      { id: "hidden-open", status: "active", durationMinutes: 30 },
      { id: "hidden-unknown", status: "waiting", durationMinutes: null },
      { id: "visible", status: "active", durationMinutes: 10 },
    ],
  )).toEqual({ plannedMinutes: 40, unestimatedCount: 1, remainingMinutes: 20 });
});
