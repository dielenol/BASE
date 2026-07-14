import { describe, expect, it } from "vitest";

import { startOfZonedDay, zonedDateTimeToUtc } from "@/lib/time-zone";

describe("time-zone conversion", () => {
  it("maps a Seoul calendar day to the correct UTC boundary", () => {
    expect(startOfZonedDay("2026-07-14", "Asia/Seoul").toISOString()).toBe(
      "2026-07-13T15:00:00.000Z",
    );
  });

  it("preserves local wall-clock time", () => {
    expect(zonedDateTimeToUtc("2026-07-14", "09:30:00", "Asia/Seoul").toISOString()).toBe(
      "2026-07-14T00:30:00.000Z",
    );
  });

  it("accounts for daylight-saving day length", () => {
    const before = startOfZonedDay("2026-03-08", "America/New_York");
    const after = startOfZonedDay("2026-03-09", "America/New_York");
    expect(after.getTime() - before.getTime()).toBe(23 * 60 * 60 * 1000);
  });
});
