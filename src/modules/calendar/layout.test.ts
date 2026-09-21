import { describe, expect, it } from "vitest";

import {
  buildFreeTimeSlots,
  eventOccursOnDay,
  getBusyMinutes,
  getRemainingPlanningWindow,
  layoutDayEvents,
} from "@/modules/calendar/layout";

const events = [
  { id: "a", startsAt: "2026-07-14T00:00:00.000Z", endsAt: "2026-07-14T02:00:00.000Z" },
  { id: "b", startsAt: "2026-07-14T00:30:00.000Z", endsAt: "2026-07-14T01:30:00.000Z" },
  { id: "c", startsAt: "2026-07-14T03:00:00.000Z", endsAt: "2026-07-14T04:00:00.000Z" },
];

describe("calendar layout", () => {
  it("starts recommendations after now and respects custom activity hours", () => {
    const window = getRemainingPlanningWindow("2026-09-22", "Asia/Seoul", "10:00", "18:30", new Date("2026-09-22T15:02:30+09:00"));
    expect(window).toEqual({ startMinute: 905, endMinute: 1110, workMinutes: 205 });
    const slots = buildFreeTimeSlots([], "2026-09-22", "Asia/Seoul", window.startMinute, window.endMinute);
    expect(slots[0].startsAt).toBe("2026-09-22T06:05:00.000Z");
    expect(getRemainingPlanningWindow("2026-09-22", "Asia/Seoul", "10:00", "18:30", new Date("2026-09-22T20:00:00+09:00"))).toEqual({ startMinute: 1110, endMinute: 1110, workMinutes: 0 });
    expect(getRemainingPlanningWindow("2026-09-22", "Asia/Seoul", "10:00", "18:30", new Date("2026-09-22T08:00:00+09:00"))).toEqual({ startMinute: 600, endMinute: 1110, workMinutes: 510 });
  });

  it("positions minute-accurate events and assigns overlap columns", () => {
    const positioned = layoutDayEvents(events, "2026-07-14", "Asia/Seoul");
    expect(positioned).toEqual([
      { id: "a", topMinutes: 180, durationMinutes: 120, column: 0, columnCount: 2 },
      { id: "b", topMinutes: 210, durationMinutes: 60, column: 1, columnCount: 2 },
      { id: "c", topMinutes: 360, durationMinutes: 60, column: 0, columnCount: 1 },
    ]);
  });

  it("merges overlap when calculating capacity and free slots", () => {
    expect(getBusyMinutes(events, "2026-07-14", "Asia/Seoul")).toBe(180);
    expect(buildFreeTimeSlots(events, "2026-07-14", "Asia/Seoul")).toEqual([
      expect.objectContaining({ startMinute: 480, endMinute: 540, durationMinutes: 60 }),
      expect.objectContaining({ startMinute: 660, endMinute: 720, durationMinutes: 60 }),
      expect.objectContaining({ startMinute: 780, endMinute: 1200, durationMinutes: 420 }),
    ]);
  });

  it("includes events crossing midnight and respects a DST-length day", () => {
    expect(
      eventOccursOnDay(
        { startsAt: "2026-07-13T14:30:00.000Z", endsAt: "2026-07-13T16:00:00.000Z" },
        "2026-07-14",
        "Asia/Seoul",
      ),
    ).toBe(true);
    expect(
      getBusyMinutes(
        [{ id: "dst", startsAt: "2026-03-08T06:30:00.000Z", endsAt: "2026-03-08T07:30:00.000Z" }],
        "2026-03-08",
        "America/New_York",
        0,
        24 * 60,
      ),
    ).toBe(60);
  });

  it("uses local 08:00~20:00 boundaries across DST transitions", () => {
    expect(
      getBusyMinutes(
        [{
          id: "spring-morning",
          startsAt: "2026-03-08T12:00:00.000Z",
          endsAt: "2026-03-08T13:00:00.000Z",
        }],
        "2026-03-08",
        "America/New_York",
      ),
    ).toBe(60);
    expect(
      getBusyMinutes(
        [{
          id: "fall-evening",
          startsAt: "2026-11-02T00:30:00.000Z",
          endsAt: "2026-11-02T01:30:00.000Z",
        }],
        "2026-11-01",
        "America/New_York",
      ),
    ).toBe(30);
  });

  it("uses Google's exclusive date boundaries for all-day events", () => {
    expect(
      eventOccursOnDay(
        {
          startsAt: "2026-07-13T15:00:00.000Z",
          endsAt: "2026-07-15T15:00:00.000Z",
          startDate: "2026-07-14",
          endDate: "2026-07-16",
        },
        "2026-07-15",
        "America/Los_Angeles",
      ),
    ).toBe(true);
    expect(
      eventOccursOnDay(
        {
          startsAt: "2026-07-13T15:00:00.000Z",
          endsAt: "2026-07-15T15:00:00.000Z",
          startDate: "2026-07-14",
          endDate: "2026-07-16",
        },
        "2026-07-16",
        "America/Los_Angeles",
      ),
    ).toBe(false);
  });
});
