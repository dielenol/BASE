import { describe, expect, it } from "vitest";
import { getReportPeriods, reportUtcRange } from "./domain";
describe("equal report intervals", () => {
  it("compares the current elapsed week with an equal explicitly dated previous interval", () => {
    const period = getReportPeriods("weekly", new Date("2026-10-13T03:00:00Z"), "Asia/Seoul");
    expect(period.days).toBe(2);
    expect(period.current).toEqual({ start: "2026-10-12", end: "2026-10-13", endExclusive: "2026-10-14" });
    expect(period.previous).toEqual({ start: "2026-10-10", end: "2026-10-11", endExclusive: "2026-10-12" });
  });
  it("keeps equal day counts when the previous month is shorter", () => {
    const period = getReportPeriods("monthly", new Date("2026-03-31T03:00:00Z"), "Asia/Seoul");
    expect(period.days).toBe(31);
    expect(period.previous).toEqual({ start: "2026-01-29", end: "2026-02-28", endExclusive: "2026-03-01" });
  });
  it("uses local-day midnight across DST instead of fixed 24-hour UTC arithmetic", () => {
    const period = getReportPeriods("monthly", new Date("2026-03-08T17:00:00Z"), "America/New_York");
    const range = reportUtcRange(period.current, period.timeZone);
    expect(range.startsAt.toISOString()).toBe("2026-03-01T05:00:00.000Z");
    expect(range.endsAt.toISOString()).toBe("2026-03-09T04:00:00.000Z");
  });
  it("changes the weekly start at the user's local Monday boundary", () => {
    expect(getReportPeriods("weekly", new Date("2026-10-11T15:00:00Z"), "Asia/Seoul").current.start).toBe("2026-10-12");
  });
});
