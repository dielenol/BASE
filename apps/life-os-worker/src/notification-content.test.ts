import {
  getDigestSchedule,
  getTimeBlockReminderSchedule,
  getTodayDigestScheduleKey,
  getWorkReminderScheduleKey,
} from "@life-os/notification-core";
import { describe, expect, it } from "vitest";

import type { ClaimedJob, NotificationStore, WorkReminderContext } from "./database.js";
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
  const workSourceId = "00000000-0000-4000-8000-000000000004";
  const workSchedule = getDigestSchedule({ localDate: "2026-08-17", localTime: "09:00", timeZone: "Asia/Seoul" });
  const workContext: WorkReminderContext = {
    enabled: true, localTime: "09:00", timeZone: "Asia/Seoul", title: "마감 작업", sourceStatus: "active", deletedAt: null,
    dueOn: "2026-08-16", reviewDueAt: new Date("2026-08-16T00:00:00Z"),
  };
  const workJob = (kind: "task_due" | "project_review") => makeJob({
    kind, sourceType: kind === "task_due" ? "task" : "project", sourceId: workSourceId,
    scheduleKey: getWorkReminderScheduleKey(kind, workSourceId, "2026-08-17"), ...workSchedule,
  });

  it.each(["task_due", "project_review"] as const)("links a due %s directly to its owned source", async (kind) => {
    const store = { loadWorkReminderContext: async () => workContext } as unknown as NotificationStore;
    expect(await prepareNotification(store, workJob(kind), workSchedule.scheduledAt)).toMatchObject({
      status: "ready", message: { body: "마감 작업", url: kind === "task_due" ? `/tasks?taskId=${workSourceId}` : `/projects/${workSourceId}`,
        tag: getWorkReminderScheduleKey(kind, workSourceId, "2026-08-17") },
    });
  });

  it.each([
    { changed: { enabled: false }, code: "PREFERENCE_DISABLED" },
    { changed: { title: null }, code: "SOURCE_MISSING" },
    { changed: { sourceStatus: "done" }, code: "SOURCE_INACTIVE" },
    { changed: { deletedAt: new Date("2026-08-16T00:00:00Z") }, code: "SOURCE_INACTIVE" },
    { changed: { dueOn: "2026-08-18" }, code: "SOURCE_NOT_DUE" },
    { changed: { localTime: "10:00" }, code: "SCHEDULE_STALE" },
  ])("revalidates task eligibility before delivery: $code", async ({ changed, code }) => {
    const store = { loadWorkReminderContext: async () => ({ ...workContext, ...changed }) } as unknown as NotificationStore;
    expect(await prepareNotification(store, workJob("task_due"), workSchedule.scheduledAt)).toEqual({ status: "skip", code });
  });

  it("skips a project reviewed after its job was claimed", async () => {
    const store = { loadWorkReminderContext: async () => ({ ...workContext, reviewDueAt: new Date("2026-08-24T00:00:00Z") }) } as unknown as NotificationStore;
    expect(await prepareNotification(store, workJob("project_review"), workSchedule.scheduledAt)).toEqual({ status: "skip", code: "SOURCE_NOT_DUE" });
  });

  it("skips a project moved to trash after its job was claimed", async () => {
    const store = { loadWorkReminderContext: async () => ({ ...workContext, deletedAt: workSchedule.scheduledAt }) } as unknown as NotificationStore;
    expect(await prepareNotification(store, workJob("project_review"), workSchedule.scheduledAt)).toEqual({ status: "skip", code: "SOURCE_INACTIVE" });
  });

  it("rejects a mismatched source and a claim lost during a settings update", async () => {
    const store = { loadWorkReminderContext: async () => null } as unknown as NotificationStore;
    expect(await prepareNotification(store, { ...workJob("task_due"), sourceId: digestScheduleId }, workSchedule.scheduledAt)).toEqual({ status: "skip", code: "SCHEDULE_KEY_INVALID" });
    expect(await prepareNotification(store, workJob("task_due"), workSchedule.scheduledAt)).toEqual({ status: "stale" });
  });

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
