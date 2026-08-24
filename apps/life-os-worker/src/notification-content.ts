import {
  getDateKeyInTimeZone,
  getDigestSchedule,
  getTimeBlockReminderSchedule,
  parseTodayDigestScheduleKey,
} from "@life-os/notification-core";

import type { ClaimedJob, NotificationStore } from "./database.js";
import type { PushMessage } from "./push.js";

export type PreparedNotification =
  | {
      status: "ready";
      message: PushMessage;
      urgency: "normal" | "high";
    }
  | { status: "skip"; code: string }
  | { status: "stale" };

export async function prepareNotification(
  store: NotificationStore,
  job: ClaimedJob,
  now: Date,
): Promise<PreparedNotification> {
  if (job.expiresAt <= now) return { status: "skip", code: "NOTIFICATION_EXPIRED" };

  if (job.kind === "test") {
    return (await store.verifyClaim(job))
      ? {
          status: "ready",
          message: {
            title: "Life OS 알림 테스트",
            body: "알림이 정상적으로 연결되었습니다.",
            url: "/today",
            tag: `test-${job.id}`,
          },
          urgency: "normal",
        }
      : { status: "stale" };
  }

  if (job.kind === "time_block_reminder") {
    const context = await store.loadTimeBlockContext(job);
    if (!context) return { status: "stale" };
    if (!context.enabled) return { status: "skip", code: "PREFERENCE_DISABLED" };
    if (
      !context.startsAt
      || !context.timeZone
      || !context.taskTitle
      || context.leadMinutes === null
    ) {
      return { status: "skip", code: "SOURCE_MISSING" };
    }
    if (
      context.taskDeletedAt
      || context.taskStatus === "done"
      || context.taskStatus === "canceled"
      || context.taskStatus === "skipped"
    ) {
      return { status: "skip", code: "SOURCE_INACTIVE" };
    }
    if (context.startsAt <= now) return { status: "skip", code: "TIME_BLOCK_STARTED" };

    let expected;
    try {
      expected = getTimeBlockReminderSchedule({
        startsAt: context.startsAt,
        leadMinutes: context.leadMinutes,
      });
    } catch {
      return { status: "skip", code: "PREFERENCE_INVALID" };
    }
    if (
      expected.scheduledAt.getTime() !== job.scheduledAt.getTime()
      || expected.expiresAt.getTime() !== job.expiresAt.getTime()
    ) {
      return { status: "skip", code: "SCHEDULE_STALE" };
    }

    const time = new Intl.DateTimeFormat("ko-KR", {
      timeZone: context.timeZone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(context.startsAt);
    return {
      status: "ready",
      message: {
        title: `${time} 시간 블록`,
        body: context.taskTitle,
        url: "/calendar",
        tag: `time-block-${job.sourceId ?? job.id}`,
      },
      urgency: "high",
    };
  }

  const parsed = parseTodayDigestScheduleKey(job.scheduleKey);
  if (!parsed || job.sourceType !== "today_digest") {
    return { status: "skip", code: "SCHEDULE_KEY_INVALID" };
  }
  const { localDate } = parsed;
  const context = await store.loadDigestContext(job, localDate);
  if (!context) return { status: "stale" };
  if (!context.enabled) return { status: "skip", code: "PREFERENCE_DISABLED" };
  if (!context.scheduleId || !context.localTime || context.onlyIfUnacknowledged === null) {
    return { status: "skip", code: "SOURCE_MISSING" };
  }
  if (!context.scheduleEnabled) return { status: "skip", code: "SOURCE_INACTIVE" };
  if (
    (parsed.scheduleId === null && job.sourceId !== null)
    || (
      parsed.scheduleId !== null
      && (job.sourceId !== parsed.scheduleId || context.scheduleId !== parsed.scheduleId)
    )
  ) {
    return { status: "skip", code: "SCHEDULE_STALE" };
  }
  if (context.onlyIfUnacknowledged && context.acknowledgedAt) {
    return { status: "skip", code: "TODAY_ALREADY_ACKNOWLEDGED" };
  }

  let expected;
  try {
    expected = getDigestSchedule({
      localDate,
      localTime: context.localTime,
      timeZone: context.timeZone,
    });
  } catch {
    return { status: "skip", code: "PREFERENCE_INVALID" };
  }
  if (
    expected.scheduledAt.getTime() !== job.scheduledAt.getTime()
    || expected.expiresAt.getTime() !== job.expiresAt.getTime()
    || getDateKeyInTimeZone(now, context.timeZone) !== localDate
  ) {
    return { status: "skip", code: "SCHEDULE_STALE" };
  }

  const body = context.total === 0
    ? "오늘 할 일이 없습니다."
    : [
        `할 일 ${context.total}개${context.overdue > 0 ? ` · 연체 ${context.overdue}개` : ""}`,
        context.tasks.map((task) => task.title).join(" · "),
      ].filter(Boolean).join("\n");
  return {
    status: "ready",
    message: {
      title: "오늘의 Life OS",
      body,
      url: `/today?notificationJobId=${encodeURIComponent(job.id)}`,
      tag: `today-digest-${context.scheduleId}-${localDate}`,
    },
    urgency: "normal",
  };
}
