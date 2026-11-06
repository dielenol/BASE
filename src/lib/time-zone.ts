import { getZonedDateTimeParts } from "./date-formatters";

export function zonedDateTimeToUtc(
  dateKey: string,
  time: string,
  timeZone: string,
) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour = 0, minute = 0, second = 0] = time.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  let candidate = target;

  // Iteration handles offset changes close to daylight-saving boundaries.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(
      getZonedDateTimeParts(new Date(candidate), timeZone)
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, Number(part.value)]),
    );
    const observed = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const correction = target - observed;
    candidate += correction;
    if (correction === 0) break;
  }

  return new Date(candidate);
}

export function startOfZonedDay(dateKey: string, timeZone: string) {
  return zonedDateTimeToUtc(dateKey, "00:00:00", timeZone);
}
