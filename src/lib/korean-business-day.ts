const DAY_MS = 86_400_000;
const holidaysByYear = new Map<number, ReadonlySet<string>>();

// National election days and temporary public holidays announced through 2026-11-03.
// Do not project election cycles: an actual election/temporary holiday needs a new entry.
const announcedHolidays: Readonly<Record<number, readonly string[]>> = {
  2000: ["04-13"],
  2002: ["06-13", "07-01", "12-19"],
  2004: ["04-15"],
  2006: ["05-31"],
  2007: ["12-19"],
  2008: ["04-09"],
  2010: ["06-02"],
  2012: ["04-11", "12-19"],
  2014: ["06-04"],
  2015: ["08-14"],
  2016: ["04-13", "05-06"],
  2017: ["05-09", "10-02"],
  2018: ["06-13"],
  2020: ["04-15", "08-17"],
  2022: ["03-09", "06-01"],
  2023: ["10-02"],
  2024: ["04-10", "10-01"],
  2025: ["01-27", "06-03"],
  2026: ["06-03"],
};

interface Holiday {
  dates: string[];
  substitute: "sunday" | "weekend" | null;
}

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) {
    throw new RangeError("Expected a valid YYYY-MM-DD calendar date");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new RangeError("Expected a valid YYYY-MM-DD calendar date");
  }
  return date;
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function moveDate(value: string, days: number): string {
  return dateKey(new Date(parseDate(value).getTime() + days * DAY_MS));
}

function isWeekend(value: string): boolean {
  const day = parseDate(value).getUTCDay();
  return day === 0 || day === 6;
}

function getYearHolidays(year: number): ReadonlySet<string> {
  const cached = holidaysByYear.get(year);
  if (cached) return cached;

  // Dangi is the Korean lunar calendar, unlike the Chinese calendar. Numeric
  // English month parts distinguish a leap month (e.g. "4bis") from regular "4".
  const lunar = new Intl.DateTimeFormat("en-US-u-ca-dangi", {
    calendar: "dangi",
    numberingSystem: "latn",
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
  });
  if (lunar.resolvedOptions().calendar !== "dangi") {
    throw new Error("Korean banking holidays require Intl dangi calendar support");
  }

  const y = String(year).padStart(4, "0");
  const holidays: Holiday[] = [];
  const add = (monthDay: string, substitute: Holiday["substitute"] = null) => {
    holidays.push({ dates: [`${y}-${monthDay}`], substitute });
  };
  add("01-01");
  add("03-01", year >= 2022 ? "weekend" : null);
  if (year <= 2005) add("04-05");
  add("05-05", year >= 2014 ? "weekend" : null);
  add("06-06");
  if (year <= 2007 || year >= 2026) {
    add("07-17", year >= 2026 ? "weekend" : null);
  }
  const nationalSubstitute = year >= 2021 ? "weekend" : null;
  add("08-15", nationalSubstitute);
  add("10-03", nationalSubstitute);
  if (year >= 2013) add("10-09", nationalSubstitute);
  add("12-25", year >= 2023 ? "weekend" : null);
  // May 1 was already a bank holiday before it became a public holiday in 2026.
  if (year >= 2026) add("05-01", "weekend");

  let lunarHolidayCount = 0;
  const cursor = parseDate(`${y}-01-01`);
  while (cursor.getUTCFullYear() === year) {
    const parts = lunar.formatToParts(cursor);
    const month = parts.find((part) => part.type === "month")?.value;
    const day = Number(parts.find((part) => part.type === "day")?.value);
    const date = dateKey(cursor);
    if ((month === "1" && day === 1) || (month === "8" && day === 15)) {
      holidays.push({
        dates: [moveDate(date, -1), date, moveDate(date, 1)],
        substitute: year >= 2014 ? "sunday" : null,
      });
      lunarHolidayCount++;
    } else if (month === "4" && day === 8) {
      holidays.push({ dates: [date], substitute: year >= 2023 ? "weekend" : null });
      lunarHolidayCount++;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  if (lunarHolidayCount !== 3) {
    throw new Error(`Unable to resolve Korean lunar holidays for ${year}`);
  }

  const publicHolidays = new Set(holidays.flatMap((holiday) => holiday.dates));
  const result = new Set(publicHolidays);
  for (const monthDay of announcedHolidays[year] ?? []) result.add(`${y}-${monthDay}`);

  const substitutedDates = new Set<string>();
  for (const holiday of holidays) {
    if (!holiday.substitute) continue;
    const needsSubstitute = holiday.dates.some((date) => {
      const weekday = parseDate(date).getUTCDay();
      if (weekday === 0 || (holiday.substitute === "weekend" && weekday === 6)) return true;
      // From 2021, overlap on weekdays creates a substitute. Earlier rules
      // also allowed overlap with another public holiday on Saturdays.
      const weekdayOverlap = year <= 2020 || weekday !== 6;
      return weekdayOverlap && holidays.some((other) => other !== holiday && other.dates.includes(date));
    });
    if (!needsSubstitute || holiday.dates.some((date) => substitutedDates.has(date))) continue;
    // Two holidays on the same date (e.g. 2025-05-05) create one substitute.
    for (const date of holiday.dates) substitutedDates.add(date);
    let substitute = holiday.dates[holiday.dates.length - 1];
    for (let offset = 0; offset < 32; offset++) {
      substitute = moveDate(substitute, 1);
      if (!isWeekend(substitute) && !result.has(substitute)) {
        result.add(substitute);
        break;
      }
      if (offset === 31) throw new Error("Unable to resolve Korean substitute holiday");
    }
  }
  result.add(`${y}-05-01`);
  holidaysByYear.set(year, result);
  return result;
}

/** Saturday/Sunday, Korean public holidays, and bank holiday May 1 are closed. */
export function isKoreanBankingDay(value: string): boolean {
  const date = parseDate(value);
  return !isWeekend(value) && !getYearHolidays(date.getUTCFullYear()).has(value);
}

/** Return the input day when open, otherwise the first following banking day. */
export function getNextKoreanBankingDay(value: string): string {
  let date = dateKey(parseDate(value));
  for (let offset = 0; offset < 32; offset++) {
    if (isKoreanBankingDay(date)) return date;
    date = moveDate(date, 1);
  }
  throw new Error("Unable to find a Korean banking day within 32 days");
}
