import { describe, expect, it } from "vitest";

import { notificationPreferenceUpdateSchema } from "@/modules/notifications/schemas";

describe("notification preference input", () => {
  it("accepts supported digest times and reminder leads", () => {
    expect(notificationPreferenceUpdateSchema.parse({
      kind: "today_digest",
      enabled: true,
      localTime: "10:05",
    })).toMatchObject({ localTime: "10:05" });
    expect(notificationPreferenceUpdateSchema.parse({
      kind: "time_block_reminder",
      enabled: true,
      leadMinutes: 30,
    })).toMatchObject({ leadMinutes: 30 });
  });

  it("rejects unsupported minute precision and lead values", () => {
    expect(() => notificationPreferenceUpdateSchema.parse({
      kind: "today_digest",
      enabled: true,
      localTime: "10:03",
    })).toThrow();
    expect(() => notificationPreferenceUpdateSchema.parse({
      kind: "time_block_reminder",
      enabled: true,
      leadMinutes: 20,
    })).toThrow();
  });
});
