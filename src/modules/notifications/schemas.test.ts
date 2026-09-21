import { describe, expect, it } from "vitest";

import {
  notificationPreferenceUpdateSchema,
  todayDigestAcknowledgementInputSchema,
  todayDigestScheduleInputSchema,
} from "@/modules/notifications/schemas";

describe("notification preference input", () => {
  it.each(["task_due", "project_review"])("requires a five-minute local time for %s", (kind) => {
    expect(notificationPreferenceUpdateSchema.parse({ kind, enabled: false, localTime: "09:05" })).toEqual({ kind, enabled: false, localTime: "09:05" });
    expect(notificationPreferenceUpdateSchema.safeParse({ kind, enabled: true, localTime: "09:03" }).success).toBe(false);
    expect(notificationPreferenceUpdateSchema.safeParse({ kind, enabled: true, leadMinutes: 10 }).success).toBe(false);
  });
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

  it("accepts master digest toggles without changing a schedule", () => {
    expect(notificationPreferenceUpdateSchema.parse({
      kind: "today_digest",
      enabled: false,
    })).toEqual({ kind: "today_digest", enabled: false });
  });

  it("validates independently managed digest schedules", () => {
    expect(todayDigestScheduleInputSchema.parse({
      localTime: "14:35",
      enabled: true,
      onlyIfUnacknowledged: true,
    })).toEqual({
      localTime: "14:35",
      enabled: true,
      onlyIfUnacknowledged: true,
    });
    expect(() => todayDigestScheduleInputSchema.parse({
      localTime: "14:32",
      enabled: true,
      onlyIfUnacknowledged: true,
    })).toThrow();
  });

  it("accepts an optional owned notification job when acknowledging Today", () => {
    expect(todayDigestAcknowledgementInputSchema.parse({})).toEqual({});
    expect(todayDigestAcknowledgementInputSchema.parse({
      notificationJobId: "09c4fa7f-98ef-48b3-a7f9-ae86436b406f",
    })).toMatchObject({ notificationJobId: expect.any(String) });
    expect(() => todayDigestAcknowledgementInputSchema.parse({
      notificationJobId: "not-a-uuid",
    })).toThrow();
  });
});
