import { describe, expect, it } from "vitest";

import {
  calendarWatchExpiration,
  calendarWatchRenewalDeadline,
} from "@/modules/calendar/watch";

describe("Google Calendar watch lifecycle", () => {
  it("requests the seven-day Calendar API lifetime", () => {
    const now = new Date("2026-09-02T00:00:00.000Z");

    expect(calendarWatchExpiration(now).toISOString()).toBe("2026-09-09T00:00:00.000Z");
  });

  it("renews two days early so a daily cron can miss one run", () => {
    const now = new Date("2026-09-02T00:00:00.000Z");

    expect(calendarWatchRenewalDeadline(now).toISOString()).toBe("2026-09-04T00:00:00.000Z");
  });
});
