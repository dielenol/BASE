import {
  getDigestSchedule,
  getTimeBlockReminderSchedule,
  getTodayDigestScheduleKey,
} from "@life-os/notification-core";
import { describe, expect, it } from "vitest";

import type { ClaimedJob, NotificationStore } from "./database.js";
import { prepareNotification } from "./notification-content.js";

const digestScheduleId = "00000000-0000-4000-8000-000000000010";

function makeJob(overrides: Partial<ClaimedJob> = {}): ClaimedJob {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    userId: "00000000-0000-4000-8000-000000000002",
    kind: "test",
    scheduleKey: "test:one",
    sourceType: "test",
    sourceId: null,
    revision: 1,
    status: "processing",
    scheduledAt: new Date("2026-08-17T00:00:00.000Z"),
    expiresAt: new Date("2026-08-17T00:10:00.000Z"),
    availableAt: new Date("2026-08-17T00:00:00.000Z"),
    attempts: 1,
    leaseToken: "00000000-0000-4000-8000-000000000003",
    leaseExpiresAt: new Date("2026-08-17T00:02:00.000Z"),
    ...overrides,
  };
}

describe("notification content preparation", () => {
  it("revalidates a time block and produces a stable collapse tag", async () => {
    const startsAt = new Date("2026-08-17T01:00:00.000Z");
    const schedule = getTimeBlockReminderSchedule({ startsAt, leadMinutes: 10 });
    const job = makeJob({
      kind: "time_block_reminder",
      scheduleKey: "time-block:block-one",
      sourceType: "time_block",
      sourceId: "00000000-0000-4000-8000-000000000004",
      scheduledAt: schedule.scheduledAt,
      expiresAt: schedule.expiresAt,
    });
    const store = {
      loadTimeBlockContext: async () => ({
        enabled: true,
        leadMinutes: 10,
        startsAt,
        timeZone: "Asia/Seoul",
        taskTitle: "집중 작업",
        taskStatus: "active",
        taskDeletedAt: null,
      }),
    } as unknown as NotificationStore;

    const prepared = await prepareNotification(
      store,
      job,
      new Date("2026-08-17T00:50:00.000Z"),
    );

    expect(prepared).toMatchObject({
      status: "ready",
      urgency: "high",
      message: {
        body: "집중 작업",
        url: "/calendar",
        tag: "time-block-00000000-0000-4000-8000-000000000004",
      },
    });
  });

  it("skips a block whose task became terminal", async () => {
    const startsAt = new Date("2026-08-17T01:00:00.000Z");
    const schedule = getTimeBlockReminderSchedule({ startsAt, leadMinutes: 10 });
    const store = {
      loadTimeBlockContext: async () => ({
        enabled: true,
        leadMinutes: 10,
        startsAt,
        timeZone: "Asia/Seoul",
        taskTitle: "완료된 작업",
        taskStatus: "done",
        taskDeletedAt: null,
      }),
    } as unknown as NotificationStore;
    expect(await prepareNotification(store, makeJob({
      kind: "time_block_reminder",
      sourceType: "time_block",
      sourceId: "00000000-0000-4000-8000-000000000004",
      scheduledAt: schedule.scheduledAt,
      expiresAt: schedule.expiresAt,
    }), new Date("2026-08-17T00:50:00.000Z"))).toEqual({
      status: "skip",
      code: "SOURCE_INACTIVE",
    });
  });

  it("sends an empty Today digest on the configured local date", async () => {
    const schedule = getDigestSchedule({
      localDate: "2026-08-17",
      localTime: "10:00",
      timeZone: "Asia/Seoul",
    });
    const store = {
      loadDigestContext: async () => ({
        enabled: true,
        scheduleId: digestScheduleId,
        scheduleEnabled: true,
        localTime: "10:00",
        onlyIfUnacknowledged: false,
        acknowledgedAt: null,
        timeZone: "Asia/Seoul",
        tasks: [],
        total: 0,
        overdue: 0,
      }),
    } as unknown as NotificationStore;
    const result = await prepareNotification(store, makeJob({
      kind: "today_digest",
      scheduleKey: getTodayDigestScheduleKey(digestScheduleId, "2026-08-17"),
      sourceType: "today_digest",
      sourceId: digestScheduleId,
      scheduledAt: schedule.scheduledAt,
      expiresAt: schedule.expiresAt,
    }), new Date("2026-08-17T01:00:00.000Z"));
    expect(result).toMatchObject({
      status: "ready",
      message: {
        body: "오늘 할 일이 없습니다.",
        url: "/today?notificationJobId=00000000-0000-4000-8000-000000000001",
        tag: `today-digest-${digestScheduleId}-2026-08-17`,
      },
    });
  });

  it("skips an acknowledgement-gated digest after Today is acknowledged", async () => {
    const schedule = getDigestSchedule({
      localDate: "2026-08-17",
      localTime: "10:00",
      timeZone: "Asia/Seoul",
    });
    const store = {
      loadDigestContext: async () => ({
        enabled: true,
        scheduleId: digestScheduleId,
        scheduleEnabled: true,
        localTime: "10:00",
        onlyIfUnacknowledged: true,
        acknowledgedAt: new Date("2026-08-17T01:00:00.000Z"),
        timeZone: "Asia/Seoul",
        tasks: [],
        total: 0,
        overdue: 0,
      }),
    } as unknown as NotificationStore;

    expect(await prepareNotification(store, makeJob({
      kind: "today_digest",
      scheduleKey: getTodayDigestScheduleKey(digestScheduleId, "2026-08-17"),
      sourceType: "today_digest",
      sourceId: digestScheduleId,
      scheduledAt: schedule.scheduledAt,
      expiresAt: schedule.expiresAt,
    }), new Date("2026-08-17T01:00:00.000Z"))).toEqual({
      status: "skip",
      code: "TODAY_ALREADY_ACKNOWLEDGED",
    });
  });

  it("drains a matching legacy digest through the backfilled schedule", async () => {
    const schedule = getDigestSchedule({
      localDate: "2026-08-17",
      localTime: "10:00",
      timeZone: "Asia/Seoul",
    });
    const store = {
      loadDigestContext: async () => ({
        enabled: true,
        scheduleId: digestScheduleId,
        scheduleEnabled: true,
        localTime: "10:00",
        onlyIfUnacknowledged: false,
        acknowledgedAt: new Date("2026-08-17T00:30:00.000Z"),
        timeZone: "Asia/Seoul",
        tasks: [],
        total: 0,
        overdue: 0,
      }),
    } as unknown as NotificationStore;

    const result = await prepareNotification(store, makeJob({
      kind: "today_digest",
      scheduleKey: "today-digest:2026-08-17",
      sourceType: "today_digest",
      sourceId: null,
      scheduledAt: schedule.scheduledAt,
      expiresAt: schedule.expiresAt,
    }), new Date("2026-08-17T01:00:00.000Z"));

    expect(result).toMatchObject({
      status: "ready",
      message: { tag: `today-digest-${digestScheduleId}-2026-08-17` },
    });
  });
});
