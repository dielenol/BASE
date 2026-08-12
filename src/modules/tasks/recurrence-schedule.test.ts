import { describe, expect, it } from "vitest";

import {
  expandSeriesOccurrences,
  getNextSeriesOccurrence,
} from "@/modules/tasks/recurrence-rule";
import {
  buildSeriesRrule,
  endsOnFromRrule,
  formatRecurrenceSchedule,
  getCarryoverDays,
  intervalFromRrule,
  weekdaysFromRrule,
} from "@/modules/tasks/recurrence-schedule";

describe("recurrence schedule", () => {
  it("keeps legacy daily rules compact and readable", () => {
    const rrule = buildSeriesRrule("daily", null, "Asia/Seoul");

    expect(rrule).toBe("FREQ=DAILY");
    expect(intervalFromRrule(rrule)).toBe(1);
    expect(formatRecurrenceSchedule(rrule, "2026-07-22")).toBe("매일");
  });

  it("builds and expands a biweekly rule for selected weekdays", () => {
    const rrule = buildSeriesRrule(
      "weekly",
      null,
      "Asia/Seoul",
      2,
      ["MO", "WE"],
    );

    expect(rrule).toBe("FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE");
    expect(weekdaysFromRrule(rrule)).toEqual(["MO", "WE"]);
    expect(formatRecurrenceSchedule(rrule, "2026-07-20")).toBe("격주 월·수");
    expect(
      expandSeriesOccurrences({
        rrule,
        startsAt: new Date("2026-07-20T00:00:00.000Z"),
        after: new Date("2026-07-19T23:59:59.999Z"),
        through: new Date("2026-08-06T00:00:00.000Z"),
      }).map((date) => date.toISOString()),
    ).toEqual([
      "2026-07-20T00:00:00.000Z",
      "2026-07-22T00:00:00.000Z",
      "2026-08-03T00:00:00.000Z",
      "2026-08-05T00:00:00.000Z",
    ]);
  });

  it("uses the start weekday for existing weekly rules without BYDAY", () => {
    expect(formatRecurrenceSchedule("FREQ=WEEKLY", "2026-07-23")).toBe("매주 목");
  });

  it("moves the first occurrence to the next selected weekday", () => {
    const startsAt = new Date("2026-07-22T00:00:00.000Z");
    const occurrence = getNextSeriesOccurrence({
      rrule: buildSeriesRrule("weekly", null, "Asia/Seoul", 1, ["MO"]),
      startsAt,
      after: new Date(startsAt.getTime() - 1),
    });

    expect(occurrence?.toISOString()).toBe("2026-07-27T00:00:00.000Z");
  });

  it("preserves an inclusive end date in the series time zone", () => {
    const rrule = buildSeriesRrule(
      "monthly",
      "2026-12-31",
      "Asia/Seoul",
      2,
    );

    expect(rrule).toContain("FREQ=MONTHLY;INTERVAL=2;UNTIL=");
    expect(endsOnFromRrule(rrule, "Asia/Seoul")).toBe("2026-12-31");
    expect(formatRecurrenceSchedule(rrule, "2026-08-31"))
      .toBe("2개월마다 31일");
  });

  it("counts carried days from the original occurrence in the series time zone", () => {
    expect(getCarryoverDays({
      seriesOccurrenceAt: "2026-07-20T00:00:00.000Z",
      plannedOn: "2026-07-22",
      timeZone: "Asia/Seoul",
    })).toBe(2);
    expect(getCarryoverDays({
      seriesOccurrenceAt: null,
      plannedOn: "2026-07-22",
      timeZone: "Asia/Seoul",
    })).toBe(0);
  });
});
