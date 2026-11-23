const MAX_CACHED_TIME_ZONES = 32;
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

const dateOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
} satisfies Intl.DateTimeFormatOptions;
const dateTimeOptions = {
  ...dateOptions,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
} satisfies Intl.DateTimeFormatOptions;

function getFormatter(
  cache: Map<string, Intl.DateTimeFormat>,
  options: Intl.DateTimeFormatOptions,
  timeZone: string,
) {
  const cached = cache.get(timeZone);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat("en-CA", { ...options, timeZone });
  // A missing time zone uses the runtime default, which can change in Node.
  if (typeof timeZone !== "string") return formatter;
  if (cache.size >= MAX_CACHED_TIME_ZONES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(timeZone, formatter);
  return formatter;
}

export function formatZonedDate(date: Date, timeZone: string) {
  return getFormatter(dateFormatters, dateOptions, timeZone).format(date);
}

export function getZonedDateTimeParts(date: Date, timeZone: string) {
  return getFormatter(dateTimeFormatters, dateTimeOptions, timeZone).formatToParts(date);
}
