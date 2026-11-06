import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => vi.resetModules());
afterEach(() => vi.restoreAllMocks());

function countFormatters() {
  const DateTimeFormat = Intl.DateTimeFormat;
  return vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (...args) {
    return new DateTimeFormat(...args);
  });
}

it("reuses each preset per zone while returning fresh date and daylight-saving results", async () => {
  const constructors = countFormatters();
  const { formatZonedDate, getZonedDateTimeParts } = await import("./date-formatters");
  const newYork = "America/New_York";
  const seoul = "Asia/Seoul";
  const overnight = new Date("2026-03-08T02:30:00Z");
  expect(formatZonedDate(overnight, newYork)).toBe("2026-03-07");
  expect(formatZonedDate(overnight, seoul)).toBe("2026-03-08");
  expect(formatZonedDate(new Date("2026-03-08T05:00:00Z"), newYork)).toBe("2026-03-08");

  function clock(instant: string, timeZone: string) {
    const parts = getZonedDateTimeParts(new Date(instant), timeZone);
    return ["hour", "minute", "second"].map((type) => parts.find((part) => part.type === type)?.value);
  }
  expect(clock("2026-03-08T06:59:59Z", newYork)).toEqual(["01", "59", "59"]);
  expect(clock("2026-03-08T07:00:00Z", newYork)).toEqual(["03", "00", "00"]);
  expect(clock("2026-03-08T07:00:00Z", seoul)).toEqual(["16", "00", "00"]);
  expect(clock("2026-03-08T05:00:00Z", newYork)).toEqual(["00", "00", "00"]);
  expect(constructors).toHaveBeenCalledTimes(4);
});

it("bounds both presets and evicts the earliest cached zone", async () => {
  const constructors = countFormatters();
  const { formatZonedDate, getZonedDateTimeParts } = await import("./date-formatters");
  const zones = Intl.supportedValuesOf("timeZone").slice(0, 33);
  const date = new Date("2026-11-06T00:00:00Z");
  for (const zone of zones) {
    formatZonedDate(date, zone);
    getZonedDateTimeParts(date, zone);
  }
  expect(constructors).toHaveBeenCalledTimes(66);
  for (const zone of zones.slice(1)) {
    formatZonedDate(date, zone);
    getZonedDateTimeParts(date, zone);
  }
  expect(constructors).toHaveBeenCalledTimes(66);
  formatZonedDate(date, zones[0]);
  getZonedDateTimeParts(date, zones[0]);
  expect(constructors).toHaveBeenCalledTimes(68);
});

it("preserves errors for invalid zones and dates", async () => {
  const { formatZonedDate, getZonedDateTimeParts } = await import("./date-formatters");
  const date = new Date("2026-11-06T00:00:00Z");
  const invalid = new Date(NaN);
  expect(() => formatZonedDate(date, "Invalid/Zone")).toThrow(RangeError);
  expect(() => getZonedDateTimeParts(date, "Invalid/Zone")).toThrow(RangeError);
  expect(() => formatZonedDate(invalid, "Asia/Seoul")).toThrow(RangeError);
  expect(() => getZonedDateTimeParts(invalid, "Asia/Seoul")).toThrow(RangeError);
});
