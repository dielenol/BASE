export { createBackgroundBudgetGuard, type BackgroundBudgetDecision } from "./resource-budget.js";

export const NOTIFICATION_PREFERENCE_KINDS = [
  "today_digest",
  "time_block_reminder",
  "task_due",
  "project_review",
] as const;

export const NOTIFICATION_KINDS = [...NOTIFICATION_PREFERENCE_KINDS, "test"] as const;

export const NOTIFICATION_JOB_STATUSES = [
  "pending",
  "processing",
  "sent",
  "partial",
  "skipped",
  "canceled",
  "dead",
] as const;

export const NOTIFICATION_DELIVERY_STATUSES = [
  "pending",
  "retrying",
  "sent",
  "gone",
  "dead",
] as const;

export const NOTIFICATION_DISPATCH_OWNERS = ["legacy", "paused", "worker"] as const;
export const NOTIFICATION_WORKER_MODES = ["shadow", "active"] as const;

export type NotificationPreferenceKind = (typeof NOTIFICATION_PREFERENCE_KINDS)[number];
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
export type NotificationJobStatus = (typeof NOTIFICATION_JOB_STATUSES)[number];
export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];
export type NotificationDispatchOwner = (typeof NOTIFICATION_DISPATCH_OWNERS)[number];
export type NotificationWorkerMode = (typeof NOTIFICATION_WORKER_MODES)[number];

export const DEFAULT_TODAY_DIGEST_LOCAL_TIME = "10:00";
export const WORK_REMINDER_KINDS = ["task_due", "project_review"] as const;
export type WorkReminderKind = (typeof WORK_REMINDER_KINDS)[number];
export const DEFAULT_WORK_REMINDER_LOCAL_TIMES: Record<WorkReminderKind, string> = {
  task_due: "09:00",
  project_review: "10:00",
};
export const MAX_TODAY_DIGEST_SCHEDULES = 12;
export const TIME_BLOCK_REMINDER_LEAD_MINUTES = [5, 10, 15, 30, 60] as const;
export type TimeBlockReminderLeadMinutes =
  (typeof TIME_BLOCK_REMINDER_LEAD_MINUTES)[number];
export const DEFAULT_TIME_BLOCK_REMINDER_LEAD_MINUTES: TimeBlockReminderLeadMinutes = 10;

export const TODAY_DIGEST_GRACE_MS = 4 * 60 * 60 * 1_000;
export const TIME_BLOCK_REMINDER_GRACE_MS = 0;
export const TEST_NOTIFICATION_VALIDITY_MS = 10 * 60 * 1_000;
export const NOTIFICATION_RETRY_BASE_MS = 30 * 1_000;
export const NOTIFICATION_RETRY_MAX_MS = 15 * 60 * 1_000;
export const NOTIFICATION_MAX_ATTEMPTS = 8;
export const NOTIFICATION_RECOVERY_SCAN_INTERVAL_MS = 10 * 60 * 1_000;
export const NOTIFICATION_IDLE_SCAN_INTERVAL_MS = 60 * 60 * 1_000;
export const NOTIFICATION_LEASE_DURATION_MS = 2 * 60 * 1_000;
export const NOTIFICATION_DISPATCH_CONTROL_ID = "notifications";
export const NOTIFICATION_OWNER_LOCK_KEY = "life-os:notification-owner";

export type NotificationSchedule = {
  scheduledAt: Date;
  expiresAt: Date;
};

export type DigestSchedule = NotificationSchedule & {
  localDate: string;
};

export function isNotificationPreferenceKind(
  value: string,
): value is NotificationPreferenceKind {
  return (NOTIFICATION_PREFERENCE_KINDS as readonly string[]).includes(value);
}

export function isNotificationKind(value: string): value is NotificationKind {
  return (NOTIFICATION_KINDS as readonly string[]).includes(value);
}

export function isTimeBlockReminderLeadMinutes(
  value: number,
): value is TimeBlockReminderLeadMinutes {
  return (TIME_BLOCK_REMINDER_LEAD_MINUTES as readonly number[]).includes(value);
}

export function isValidDigestLocalTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5][05]$/.test(value);
}

export function getDateKeyInTimeZone(date: Date, timeZone: string) {
  const parts = formatZonedParts(date, timeZone);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function zonedDateTimeToUtc(
  dateKey: string,
  localTime: string,
  timeZone: string,
) {
  const { year, month, day } = parseDateKey(dateKey);
  const { hour, minute, second } = parseLocalTime(localTime);
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  let candidate = target;

  // Starting from the UTC-shaped wall clock and correcting against Intl selects
  // the earlier occurrence during a fall-back overlap. During a spring-forward
  // gap the correction oscillates; an odd number of corrections resolves to the
  // same compatible, post-gap instant used by common calendar implementations.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const observed = formatZonedParts(new Date(candidate), timeZone);
    const observedWallClock = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second,
    );
    const correction = target - observedWallClock;
    candidate += correction;
    if (correction === 0) break;
  }

  return new Date(candidate);
}

export function getDigestSchedule({
  localDate,
  localTime,
  timeZone,
}: {
  localDate: string;
  localTime: string;
  timeZone: string;
}): DigestSchedule {
  if (!isValidDigestLocalTime(localTime)) {
    throw new RangeError("Digest local time must be an HH:mm value on a five-minute boundary.");
  }

  const scheduledAt = zonedDateTimeToUtc(localDate, localTime, timeZone);
  const nextLocalDate = addDateKeyDays(localDate, 1);
  const nextMidnight = zonedDateTimeToUtc(nextLocalDate, "00:00", timeZone);
  const graceExpiry = new Date(scheduledAt.getTime() + TODAY_DIGEST_GRACE_MS);
  const expiresAt = graceExpiry < nextMidnight ? graceExpiry : nextMidnight;

  return { localDate, scheduledAt, expiresAt };
}

export function getNextDigestSchedule({
  now = new Date(),
  localTime,
  timeZone,
}: {
  now?: Date;
  localTime: string;
  timeZone: string;
}): DigestSchedule {
  const localDate = getDateKeyInTimeZone(now, timeZone);
  const today = getDigestSchedule({ localDate, localTime, timeZone });
  if (now < today.expiresAt) return today;

  return getDigestSchedule({
    localDate: addDateKeyDays(localDate, 1),
    localTime,
    timeZone,
  });
}

export function getTimeBlockReminderSchedule({
  startsAt,
  leadMinutes,
}: {
  startsAt: Date;
  leadMinutes: number;
}): NotificationSchedule {
  if (!isTimeBlockReminderLeadMinutes(leadMinutes)) {
    throw new RangeError("Time-block lead minutes must be one of 5, 10, 15, 30, or 60.");
  }
  if (!Number.isFinite(startsAt.getTime())) throw new RangeError("startsAt must be valid.");

  return {
    scheduledAt: new Date(startsAt.getTime() - leadMinutes * 60 * 1_000),
    expiresAt: new Date(startsAt),
  };
}

export function getTestNotificationSchedule(now = new Date()): NotificationSchedule {
  if (!Number.isFinite(now.getTime())) throw new RangeError("now must be valid.");
  return {
    scheduledAt: new Date(now),
    expiresAt: new Date(now.getTime() + TEST_NOTIFICATION_VALIDITY_MS),
  };
}

export function getNotificationRetryDelayMs(
  attempt: number,
  random: () => number = Math.random,
  retryAfterMs?: number,
) {
  assertPositiveAttempt(attempt);
  if (retryAfterMs !== undefined) {
    if (!Number.isFinite(retryAfterMs) || retryAfterMs < 0) {
      throw new RangeError("retryAfterMs must be a non-negative finite number.");
    }
    return Math.min(Math.round(retryAfterMs), NOTIFICATION_RETRY_MAX_MS);
  }

  const exponential = Math.min(
    NOTIFICATION_RETRY_BASE_MS * 2 ** (attempt - 1),
    NOTIFICATION_RETRY_MAX_MS,
  );
  const randomValue = Math.min(1, Math.max(0, random()));
  const jittered = Math.round(exponential * (0.8 + randomValue * 0.4));
  return Math.min(jittered, NOTIFICATION_RETRY_MAX_MS);
}

export function getNextNotificationRetryAt({
  attempt,
  now = new Date(),
  expiresAt,
  random = Math.random,
  retryAfterMs,
}: {
  attempt: number;
  now?: Date;
  expiresAt: Date;
  random?: () => number;
  retryAfterMs?: number;
}) {
  assertPositiveAttempt(attempt);
  if (attempt >= NOTIFICATION_MAX_ATTEMPTS || isNotificationExpired(expiresAt, now)) {
    return null;
  }

  const retryAt = new Date(
    now.getTime() + getNotificationRetryDelayMs(attempt, random, retryAfterMs),
  );
  return retryAt < expiresAt ? retryAt : null;
}

export function isNotificationExpired(expiresAt: Date, now = new Date()) {
  return expiresAt.getTime() <= now.getTime();
}

export function getNotificationTtlSeconds(expiresAt: Date, now = new Date()) {
  return Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / 1_000));
}

export function getTimeBlockScheduleKey(timeBlockId: string) {
  return `time-block:${assertScheduleKeyPart(timeBlockId)}`;
}

export function getWorkReminderScheduleKey(kind: WorkReminderKind, sourceId: string, localDate: string) {
  parseDateKey(localDate);
  return `${kind}:${assertScheduleKeyPart(sourceId)}:${localDate}`;
}

export function parseWorkReminderScheduleKey(scheduleKey: string): {
  kind: WorkReminderKind;
  sourceId: string;
  localDate: string;
} | null {
  const match = /^(task_due|project_review):([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(scheduleKey);
  if (!match) return null;
  try {
    parseDateKey(match[3]);
    return { kind: match[1] as WorkReminderKind, sourceId: assertScheduleKeyPart(match[2]), localDate: match[3] };
  } catch {
    return null;
  }
}

export function isWorkReminderSourceDue(input: {
  kind: WorkReminderKind;
  dueOn: string | null;
  reviewDueAt: Date | null;
  localDate: string;
  at: Date;
}) {
  return input.kind === "task_due"
    ? input.dueOn !== null && input.dueOn <= input.localDate
    : input.reviewDueAt !== null && input.reviewDueAt <= input.at;
}

// Seed two local dates so the normal queue timer can deliver without waiting
// for the recovery scan. The same local-date key survives preference changes.
export function getWorkReminderSchedules(input: {
  kind: WorkReminderKind;
  localTime: string;
  timeZone: string;
  dueOn: string | null;
  reviewDueAt: Date | null;
  now: Date;
}): DigestSchedule[] {
  const first = getNextDigestSchedule(input);
  const second = getNextDigestSchedule({ ...input, now: first.expiresAt });
  return [first, second].filter((schedule) => isWorkReminderSourceDue({
    ...input,
    localDate: schedule.localDate,
    at: schedule.scheduledAt > input.now ? schedule.scheduledAt : input.now,
  }));
}

export function getTodayDigestScheduleKey(scheduleId: string, localDate: string) {
  const normalizedScheduleId = assertScheduleKeyPart(scheduleId);
  parseDateKey(localDate);
  return `today-digest:${normalizedScheduleId}:${localDate}`;
}

export function parseTodayDigestScheduleKey(scheduleKey: string): {
  scheduleId: string | null;
  localDate: string;
} | null {
  const canonicalMatch = /^today-digest:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(
    scheduleKey,
  );
  const legacyMatch = /^today-digest:(\d{4}-\d{2}-\d{2})$/.exec(scheduleKey);

  try {
    if (canonicalMatch) {
      const scheduleId = assertScheduleKeyPart(canonicalMatch[1]);
      const localDate = canonicalMatch[2];
      parseDateKey(localDate);
      return { scheduleId, localDate };
    }
    if (legacyMatch) {
      const localDate = legacyMatch[1];
      parseDateKey(localDate);
      return { scheduleId: null, localDate };
    }
  } catch {
    return null;
  }

  return null;
}

export function getTestNotificationScheduleKey(id: string) {
  return `test:${assertScheduleKeyPart(id)}`;
}

// Concise aliases keep call sites readable while the get-prefixed names remain
// available for discoverability and backwards compatibility.
export const timeBlockReminderScheduleKey = getTimeBlockScheduleKey;
export const todayDigestScheduleKey = getTodayDigestScheduleKey;
export const testNotificationScheduleKey = getTestNotificationScheduleKey;

function addDateKeyDays(dateKey: string, days: number) {
  const { year, month, day } = parseDateKey(dateKey);
  const date = new Date(Date.UTC(year, month - 1, day + days, 12));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function parseDateKey(dateKey: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new RangeError("Date key must use YYYY-MM-DD.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() + 1 !== month ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError("Date key must be a real calendar date.");
  }
  return { year, month, day };
}

function parseLocalTime(localTime: string) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(localTime);
  if (!match) throw new RangeError("Local time must use HH:mm or HH:mm:ss.");
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) {
    throw new RangeError("Local time is outside the clock range.");
  }
  return { hour, minute, second };
}

function formatZonedParts(date: Date, timeZone: string) {
  if (!Number.isFinite(date.getTime())) throw new RangeError("Date must be valid.");
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const values = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

function assertPositiveAttempt(attempt: number) {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new RangeError("attempt must be a positive integer.");
  }
}

function assertScheduleKeyPart(value: string) {
  const normalized = value.trim();
  if (!normalized || normalized.includes(":")) {
    throw new RangeError("Schedule key IDs must be non-empty and cannot contain a colon.");
  }
  return normalized;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}
