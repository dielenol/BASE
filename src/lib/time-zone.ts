export function zonedDateTimeToUtc(
  dateKey: string,
  time: string,
  timeZone: string,
) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour = 0, minute = 0, second = 0] = time.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute, second);
  let candidate = target;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  // Iteration handles offset changes close to daylight-saving boundaries.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(candidate))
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
