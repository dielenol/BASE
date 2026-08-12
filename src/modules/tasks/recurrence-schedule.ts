import { zonedDateTimeToUtc } from "@/lib/time-zone";

export const recurrenceFrequencies = ["daily", "weekly", "monthly"] as const;
export const recurrenceWeekdays = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;

export type RecurrenceFrequency = (typeof recurrenceFrequencies)[number];
export type RecurrenceWeekday = (typeof recurrenceWeekdays)[number];

const weekdayLabels: Record<RecurrenceWeekday, string> = {
  MO: "월",
  TU: "화",
  WE: "수",
  TH: "목",
  FR: "금",
  SA: "토",
  SU: "일",
};

export function frequencyFromRrule(rrule: string): RecurrenceFrequency {
  const frequency = /(?:^|;)FREQ=(DAILY|WEEKLY|MONTHLY)(?:;|$)/.exec(
    rrule.toUpperCase(),
  )?.[1];
  if (frequency === "DAILY") return "daily";
  if (frequency === "MONTHLY") return "monthly";
  return "weekly";
}

export function intervalFromRrule(rrule: string) {
  const interval = Number(
    /(?:^|;)INTERVAL=(\d+)(?:;|$)/.exec(rrule.toUpperCase())?.[1] ?? "1",
  );
  return Number.isInteger(interval) && interval > 0 ? interval : 1;
}

export function weekdaysFromRrule(rrule: string): RecurrenceWeekday[] {
  const values = /(?:^|;)BYDAY=([A-Z,]+)(?:;|$)/
    .exec(rrule.toUpperCase())?.[1]
    ?.split(",") ?? [];
  return recurrenceWeekdays.filter((weekday) => values.includes(weekday));
}

export function endsOnFromRrule(rrule: string, timeZone: string) {
  const until = /(?:^|;)UNTIL=(\d{8}T\d{6}Z)(?:;|$)/.exec(
    rrule.toUpperCase(),
  )?.[1];
  if (!until) return null;
  const iso = until.replace(
    /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
    "$1-$2-$3T$4:$5:$6Z",
  );
  return dateKeyInTimeZone(new Date(iso), timeZone);
}

export function buildSeriesRrule(
  frequency: RecurrenceFrequency,
  endsOn: string | null | undefined,
  timeZone: string,
  interval = 1,
  weekdays: readonly RecurrenceWeekday[] = [],
) {
  const parts = [
    `FREQ=${{
      daily: "DAILY",
      weekly: "WEEKLY",
      monthly: "MONTHLY",
    }[frequency]}`,
  ];
  if (interval > 1) parts.push(`INTERVAL=${interval}`);
  if (frequency === "weekly") {
    const selectedWeekdays = recurrenceWeekdays.filter((weekday) =>
      weekdays.includes(weekday),
    );
    if (selectedWeekdays.length > 0) {
      parts.push(`BYDAY=${selectedWeekdays.join(",")}`);
    }
  }
  if (endsOn) {
    const until = zonedDateTimeToUtc(endsOn, "23:59:59", timeZone)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");
    parts.push(`UNTIL=${until}`);
  }
  return parts.join(";");
}

export function weekdayFromDateKey(dateKey: string): RecurrenceWeekday {
  const [year, month, day] = dateKey.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const)[weekday];
}

export function formatRecurrenceSchedule(rrule: string, startsOn: string) {
  const frequency = frequencyFromRrule(rrule);
  const interval = intervalFromRrule(rrule);
  if (frequency === "daily") {
    return interval === 1 ? "매일" : `${interval}일마다`;
  }
  if (frequency === "monthly") {
    const day = Number(startsOn.slice(8, 10));
    return interval === 1 ? `매월 ${day}일` : `${interval}개월마다 ${day}일`;
  }

  const weekdays = weekdaysFromRrule(rrule);
  const dayLabels = (weekdays.length > 0 ? weekdays : [weekdayFromDateKey(startsOn)])
    .map((weekday) => weekdayLabels[weekday])
    .join("·");
  if (interval === 1) return `매주 ${dayLabels}`;
  if (interval === 2) return `격주 ${dayLabels}`;
  return `${interval}주마다 ${dayLabels}`;
}

export function getCarryoverDays(input: {
  seriesOccurrenceAt: Date | string | null;
  plannedOn: string | null;
  timeZone: string;
}) {
  if (!input.seriesOccurrenceAt || !input.plannedOn) return 0;
  const occurrenceOn = dateKeyInTimeZone(
    new Date(input.seriesOccurrenceAt),
    input.timeZone,
  );
  const occurrenceDay = Date.UTC(...dateKeyParts(occurrenceOn));
  const plannedDay = Date.UTC(...dateKeyParts(input.plannedOn));
  return Math.max(0, Math.round((plannedDay - occurrenceDay) / 86_400_000));
}

function dateKeyParts(dateKey: string): [number, number, number] {
  const [year, month, day] = dateKey.split("-").map(Number);
  return [year, month - 1, day];
}

function dateKeyInTimeZone(value: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}
