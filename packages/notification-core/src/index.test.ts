import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_TODAY_DIGEST_LOCAL_TIME,
  DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
  MAX_TODAY_DIGEST_SCHEDULES,
  NOTIFICATION_MAX_ATTEMPTS,
  NOTIFICATION_RETRY_MAX_MS,
  TEST_NOTIFICATION_VALIDITY_MS,
  getDateKeyInTimeZone,
  getDigestSchedule,
  getNextDigestSchedule,
  getNextNotificationRetryAt,
  getNotificationRetryDelayMs,
  getNotificationTtlSeconds,
  getTestNotificationSchedule,
  getTestNotificationScheduleKey,
  getTimeBlockReminderSchedule,
  getTimeBlockScheduleKey,
  getTodayDigestScheduleKey,
  getWorkReminderScheduleKey,
  getWorkReminderSchedules,
  parseWorkReminderScheduleKey,
  isNotificationExpired,
  isValidDigestLocalTime,
  parseTodayDigestScheduleKey,
  zonedDateTimeToUtc,
} from "./index";

afterEach(() => {
  vi.useRealTimers();
});

describe("daily task and project reminder scheduling", () => {
  it("uses the user's local due date and retains overdue tasks in the catch-up window", () => {
    const input = { kind: "task_due" as const, localTime: "09:00", timeZone: "America/Los_Angeles", reviewDueAt: null, now: new Date("2026-09-23T01:00:00Z") };
    expect(getWorkReminderSchedules({ ...input, dueOn: "2026-09-23" }).map((row) => row.localDate)).toEqual(["2026-09-23", "2026-09-24"]);
    expect(getWorkReminderSchedules({ ...input, now: new Date("2026-09-22T18:00:00Z"), dueOn: "2026-09-21" })[0]).toMatchObject({
      localDate: "2026-09-22", scheduledAt: new Date("2026-09-22T16:00:00Z"),
    });
    expect(getWorkReminderSchedules({ ...input, now: new Date("2026-09-22T15:00:00Z"), dueOn: "2026-09-23" }).map((row) => row.localDate)).toEqual(["2026-09-23"]);
  });

  it("queues projects only once their review interval has elapsed and keeps date-based keys stable", () => {
    const schedules = getWorkReminderSchedules({ kind: "project_review", localTime: "10:00", timeZone: "Asia/Seoul", dueOn: null,
      reviewDueAt: new Date("2026-09-22T04:00:00Z"), now: new Date("2026-09-22T00:00:00Z") });
    expect(schedules.map((row) => row.localDate)).toEqual(["2026-09-23"]);
    const key = getWorkReminderScheduleKey("project_review", "project-one", schedules[0].localDate);
    expect(parseWorkReminderScheduleKey(key)).toEqual({ kind: "project_review", sourceId: "project-one", localDate: "2026-09-23" });
    expect(parseWorkReminderScheduleKey("task_due:one:2026-02-30")).toBeNull();
    expect(parseWorkReminderScheduleKey("task_due:one:extra:2026-09-23")).toBeNull();
  });
});

describe("digest scheduling", () => {
  it("schedules the default KST digest using a fake clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-08-17T00:30:00.000Z");

    expect(
      getNextDigestSchedule({
        localTime: DEFAULT_TODAY_DIGEST_LOCAL_TIME,
        timeZone: "Asia/Seoul",
      }),
    ).toEqual({
      localDate: "2026-08-17",
      scheduledAt: new Date("2026-08-17T01:00:00.000Z"),
      expiresAt: new Date("2026-08-17T05:00:00.000Z"),
    });
  });

  it("keeps today's digest during its catch-up window and advances after expiry", () => {
    const duringGrace = getNextDigestSchedule({
      now: new Date("2026-08-17T03:00:00.000Z"),
      localTime: "10:00",
      timeZone: "Asia/Seoul",
    });
    const afterGrace = getNextDigestSchedule({
      now: new Date("2026-08-17T05:00:00.000Z"),
      localTime: "10:00",
      timeZone: "Asia/Seoul",
    });

    expect(duringGrace.localDate).toBe("2026-08-17");
    expect(afterGrace).toEqual({
      localDate: "2026-08-18",
      scheduledAt: new Date("2026-08-18T01:00:00.000Z"),
      expiresAt: new Date("2026-08-18T05:00:00.000Z"),
    });
  });

  it("caps a late digest at local midnight", () => {
    expect(
      getDigestSchedule({
        localDate: "2026-08-17",
        localTime: "22:00",
        timeZone: "Asia/Seoul",
      }),
    ).toEqual({
      localDate: "2026-08-17",
      scheduledAt: new Date("2026-08-17T13:00:00.000Z"),
      expiresAt: new Date("2026-08-17T15:00:00.000Z"),
    });
  });

  it("uses compatible DST gap handling and the earlier overlap occurrence", () => {
    expect(zonedDateTimeToUtc("2026-03-08", "02:30", "America/Los_Angeles")).toEqual(
      new Date("2026-03-08T10:30:00.000Z"),
    );
    expect(zonedDateTimeToUtc("2026-11-01", "01:30", "America/Los_Angeles")).toEqual(
      new Date("2026-11-01T08:30:00.000Z"),
    );
  });

  it("validates dates, time zones, and five-minute digest boundaries", () => {
    expect(isValidDigestLocalTime("09:55")).toBe(true);
    expect(isValidDigestLocalTime("09:57")).toBe(false);
    expect(() =>
      getDigestSchedule({
        localDate: "2026-02-30",
        localTime: "10:00",
        timeZone: "Asia/Seoul",
      }),
    ).toThrow(RangeError);
    expect(() => getDateKeyInTimeZone(new Date(), "Not/A_Time_Zone")).toThrow(RangeError);
  });
});

describe("time-block and test scheduling", () => {
  it("expires a reminder when its time block starts", () => {
    const startsAt = new Date("2026-08-17T04:00:00.000Z");
    expect(
      getTimeBlockReminderSchedule({
        startsAt,
        leadMinutes: DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES,
      }),
    ).toEqual({
      scheduledAt: new Date("2026-08-17T03:50:00.000Z"),
      expiresAt: startsAt,
    });
    expect(() => getTimeBlockReminderSchedule({ startsAt, leadMinutes: 7 })).toThrow(
      RangeError,
    );
  });

  it("gives test notifications a ten-minute validity window", () => {
    const now = new Date("2026-08-17T04:00:00.000Z");
    expect(getTestNotificationSchedule(now)).toEqual({
      scheduledAt: now,
      expiresAt: new Date(now.getTime() + TEST_NOTIFICATION_VALIDITY_MS),
    });
  });
});

describe("retry and expiry policy", () => {
  it("uses exponential backoff with bounded injectable jitter", () => {
    expect(getNotificationRetryDelayMs(1, () => 0.5)).toBe(30_000);
    expect(getNotificationRetryDelayMs(2, () => 0.5)).toBe(60_000);
    expect(getNotificationRetryDelayMs(6, () => 0.5)).toBe(NOTIFICATION_RETRY_MAX_MS);
    expect(getNotificationRetryDelayMs(1, () => 0.5, 120_000)).toBe(120_000);
    expect(getNotificationRetryDelayMs(1, () => 0.5, 2_000_000)).toBe(
      NOTIFICATION_RETRY_MAX_MS,
    );
  });

  it("stops retrying at the attempt limit or when the next attempt reaches expiry", () => {
    const now = new Date("2026-08-17T04:00:00.000Z");
    const expiresAt = new Date("2026-08-17T04:01:00.000Z");

    expect(
      getNextNotificationRetryAt({ attempt: 1, now, expiresAt, random: () => 0.5 }),
    ).toEqual(new Date("2026-08-17T04:00:30.000Z"));
    expect(
      getNextNotificationRetryAt({
        attempt: 2,
        now,
        expiresAt,
        random: () => 0.5,
      }),
    ).toBeNull();
    expect(
      getNextNotificationRetryAt({
        attempt: NOTIFICATION_MAX_ATTEMPTS,
        now,
        expiresAt: new Date("2026-08-18T04:00:00.000Z"),
      }),
    ).toBeNull();
  });

  it("uses inclusive expiry and rounds a positive TTL up", () => {
    const now = new Date("2026-08-17T04:00:00.500Z");
    expect(isNotificationExpired(new Date("2026-08-17T04:00:00.500Z"), now)).toBe(true);
    expect(getNotificationTtlSeconds(new Date("2026-08-17T04:00:01.001Z"), now)).toBe(1);
  });
});

describe("schedule keys", () => {
  it("creates stable, namespaced keys", () => {
    expect(getTimeBlockScheduleKey("a1")).toBe("time-block:a1");
    expect(getTodayDigestScheduleKey("schedule-1", "2026-08-17")).toBe(
      "today-digest:schedule-1:2026-08-17",
    );
    expect(getTestNotificationScheduleKey("b2")).toBe("test:b2");
    expect(() => getTimeBlockScheduleKey("bad:key")).toThrow(RangeError);
    expect(() => getTodayDigestScheduleKey("bad:key", "2026-08-17")).toThrow(
      RangeError,
    );
    expect(() => getTodayDigestScheduleKey("schedule-1", "2026-02-30")).toThrow(
      RangeError,
    );
    expect(MAX_TODAY_DIGEST_SCHEDULES).toBe(12);
  });

  it("parses canonical and legacy digest keys without throwing on malformed input", () => {
    expect(parseTodayDigestScheduleKey("today-digest:schedule-1:2026-08-17")).toEqual({
      scheduleId: "schedule-1",
      localDate: "2026-08-17",
    });
    expect(parseTodayDigestScheduleKey("today-digest:2026-08-17")).toEqual({
      scheduleId: null,
      localDate: "2026-08-17",
    });
    expect(parseTodayDigestScheduleKey("today-digest::2026-08-17")).toBeNull();
    expect(parseTodayDigestScheduleKey("today-digest:schedule-1:2026-02-30")).toBeNull();
    expect(parseTodayDigestScheduleKey("time-block:schedule-1")).toBeNull();
  });
});
