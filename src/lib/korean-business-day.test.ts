import { describe, expect, it } from "vitest";

import { getNextKoreanBankingDay, isKoreanBankingDay } from "@/lib/korean-business-day";

describe("Korean banking business days", () => {
  it.each([
    ["2026-01-30", "2026-01-30"],
    ["2026-01-31", "2026-02-02"],
    ["2026-02-28", "2026-03-03"],
    ["2026-05-24", "2026-05-26"],
    ["2026-09-24", "2026-09-28"],
    ["2026-09-26", "2026-09-28"],
    ["2026-10-03", "2026-10-06"],
    ["2026-12-25", "2026-12-28"],
    ["2022-12-31", "2023-01-02"],
  ])("rolls %s forward to %s, including the original date", (date, expected) => {
    expect(getNextKoreanBankingDay(date)).toBe(expected);
  });

  it.each([
    "2026-01-01", "2026-03-01", "2026-05-01", "2026-05-05",
    "2026-06-06", "2026-07-17", "2026-08-15", "2026-10-03",
    "2026-10-09", "2026-12-25",
  ])("excludes the solar holiday %s", (date) => {
    expect(isKoreanBankingDay(date)).toBe(false);
  });

  // 2026 KASA almanac and 2020 MSIT almanac / KASI lunar conversion fixtures.
  it.each([
    ["2026-02-16", "2026-02-19"],
    ["2026-02-17", "2026-02-19"],
    ["2026-02-18", "2026-02-19"],
    ["2026-09-25", "2026-09-28"],
    ["2020-01-24", "2020-01-28"],
    ["2020-04-30", "2020-05-04"],
    ["2020-09-30", "2020-10-05"],
  ])("honors Korean lunar holiday %s", (date, expected) => {
    expect(getNextKoreanBankingDay(date)).toBe(expected);
  });

  it("does not treat leap lunar April 8 as Buddha's birthday", () => {
    expect(isKoreanBankingDay("2001-05-01")).toBe(false);
    expect(isKoreanBankingDay("2001-05-30")).toBe(true);
    expect(getNextKoreanBankingDay("2020-05-30")).toBe("2020-06-01");
  });

  it.each([
    ["2013-02-12", true], // Before substitute holidays were introduced in Nov 2013.
    ["2014-09-10", false],
    ["2020-08-17", false], // Announced temporary holiday, not the later blanket rule.
    ["2021-08-16", false],
    ["2021-10-04", false],
    ["2021-10-11", false],
    ["2022-12-26", true],
    ["2023-05-29", false],
    ["2022-05-09", true], // Buddha weekend substitutes began in 2023.
    ["2021-05-03", true], // Bank May 1 did not yet create substitutes.
    ["2027-05-03", false],
    ["2026-06-08", true], // Memorial Day has no weekend substitute.
    ["2025-05-06", false],
    ["2025-05-07", true], // Children's Day + Buddha on May 5 share one substitute.
  ])("applies the law in effect on %s", (date, expected) => {
    expect(isKoreanBankingDay(date)).toBe(expected);
  });

  it.each([
    ["2005-04-05", false],
    ["2006-04-05", true],
    ["2007-07-17", false],
    ["2008-07-17", true],
    ["2025-07-17", true],
    ["2026-07-17", false],
    ["2027-07-19", false],
    ["2012-10-09", true],
    ["2013-10-09", false],
  ])("handles historical solar holiday changes on %s", (date, expected) => {
    expect(isKoreanBankingDay(date)).toBe(expected);
  });

  it.each([
    "2002-07-01", "2015-08-14", "2016-05-06", "2017-05-09",
    "2017-10-02", "2023-10-02", "2024-04-10", "2024-10-01",
    "2025-01-27", "2025-06-03", "2026-06-03",
  ])("includes announced temporary or election holiday %s", (date) => {
    expect(isKoreanBankingDay(date)).toBe(false);
  });

  it("does not invent annual temporary holidays or future election dates", () => {
    expect(isKoreanBankingDay("2025-10-01")).toBe(true);
    expect(isKoreanBankingDay("2025-10-10")).toBe(true);
    expect(isKoreanBankingDay("2028-04-12")).toBe(true);
  });

  it("supports long loan schedules past 2100 using current rules", () => {
    expect(isKoreanBankingDay("2126-01-23")).toBe(false);
    expect(isKoreanBankingDay("2126-04-30")).toBe(false);
    expect(isKoreanBankingDay("2126-05-29")).toBe(true); // Leap April 8.
    expect(isKoreanBankingDay("2126-10-01")).toBe(false);
    expect(isKoreanBankingDay("2126-07-17")).toBe(false);
    expect(getNextKoreanBankingDay("2126-07-17")).toMatch(/^2126-07-\d{2}$/);
  });

  it("supports ordinary pre-2000 dates without inventing a year cutoff", () => {
    expect(getNextKoreanBankingDay("1998-02-03")).toBe("1998-02-03");
    expect(getNextKoreanBankingDay("0098-02-04")).toMatch(/^0098-02-\d{2}$/);
    expect(isKoreanBankingDay("9999-12-31")).toBe(true);
  });

  it("is independent of the host timezone", () => {
    const previous = process.env.TZ;
    try {
      for (const timezone of ["America/Los_Angeles", "Asia/Seoul", "Pacific/Kiritimati"]) {
        process.env.TZ = timezone;
        expect(getNextKoreanBankingDay("2026-10-03")).toBe("2026-10-06");
      }
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });

  it.each([
    "", "2026-2-03", "2026-02-30", "2025-02-29", "2026-13-01",
    "2026-00-01", "2026-01-00", "2026-01-01T00:00:00Z", "not-a-date", "0000-01-01",
  ])("rejects invalid date %j before searching", (date) => {
    expect(() => getNextKoreanBankingDay(date)).toThrow(RangeError);
    expect(() => isKoreanBankingDay(date)).toThrow(RangeError);
  });
});
