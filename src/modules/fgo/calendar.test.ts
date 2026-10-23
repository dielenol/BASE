import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { getFgoCalendar, normalizeFgoCalendar, parseFgoCalendarQuery } from "./calendar";

const seconds = (date: string) => Date.parse(date) / 1000;
const event = { id: 80520, name: "CBC 2026\n그의 이름은 단테", startedAt: seconds("2026-10-14T12:00:00+09:00"), endedAt: seconds("2026-11-05T23:59:59+09:00") };
const pickup = {
  id: 50030851, name: "CBC 2026 제갈공명 픽업 소환", imageId: 83407, type: "stone",
  openedAt: seconds("2026-10-24T12:00:00+09:00"), closedAt: seconds("2026-10-26T23:59:59+09:00"), featuredSvtIds: [501900],
};
const image = "https://static.atlasacademy.io/KR/Banner/event_war_80501.png";
const requestData = (events: unknown = [event], gachas: unknown = [pickup], detail: unknown = { id: event.id, banner: image }) => {
  const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockImplementation(async (url) => Response.json(
    url.includes("basic_event.json") ? events : url.includes("nice_gacha.json") ? gachas : detail,
  ));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("regional FGO calendar normalization", () => {
  it("preserves game-data provenance, regional banners and featured servant IDs", () => {
    const data = normalizeFgoCalendar("KR", "2026-10", [event], [pickup], Date.parse("2026-10-23T00:00:00Z"));
    expect(data.fetchedAt).toBe("2026-10-23T00:00:00.000Z");
    expect(data.entries).toEqual([
      expect.objectContaining({ id: "event:80520", kind: "event", title: "CBC 2026 그의 이름은 단테", startAt: "2026-10-14T03:00:00.000Z", endAt: "2026-11-05T14:59:59.000Z", sourceUrl: "https://api.atlasacademy.io/nice/KR/event/80520", image: null, summonType: null }),
      expect.objectContaining({ id: "pickup:50030851", kind: "pickup", confidence: "confirmed", source: "atlas", servantIds: [501900], summonType: "stone", sourceUrl: "https://api.atlasacademy.io/nice/KR/gacha/50030851", image: "https://static.atlasacademy.io/KR/SummonBanners/img_summon_83407.png" }),
    ]);
    expect(data.notice).toContain("공식 공지 확인을 뜻하지 않으며");
    expect(data.notice).toContain("UTC+9");
  });

  it("uses both KST month boundaries, including a range ending exactly at month start", () => {
    const rows = [
      { ...event, id: 1, startedAt: seconds("2026-09-30T23:00:00+09:00"), endedAt: seconds("2026-10-01T00:00:00+09:00") },
      { ...event, id: 2, startedAt: seconds("2026-09-30T23:00:00+09:00"), endedAt: seconds("2026-09-30T23:59:59+09:00") },
      { ...event, id: 3, startedAt: seconds("2026-10-31T23:59:59+09:00"), endedAt: seconds("2026-11-02T00:00:00+09:00") },
      { ...event, id: 4, startedAt: seconds("2026-11-01T00:00:00+09:00"), endedAt: seconds("2026-11-03T00:00:00+09:00") },
    ];
    expect(normalizeFgoCalendar("JP", "2026-10", rows, []).entries.map((row) => row.id)).toEqual(["event:1", "event:3"]);
    expect(normalizeFgoCalendar("JP", "2026-11", rows, []).entries.map((row) => row.id)).toEqual(["event:3", "event:4"]);
  });

  it("handles leap February and the year rollover without local-machine timezone dependence", () => {
    const leap = { ...event, startedAt: seconds("2028-02-29T23:59:59+09:00"), endedAt: seconds("2028-03-01T00:00:01+09:00") };
    expect(normalizeFgoCalendar("KR", "2028-02", [leap], []).entries).toHaveLength(1);
    const newYear = { ...event, startedAt: seconds("2100-12-31T23:59:59+09:00"), endedAt: seconds("2101-01-01T00:00:01+09:00") };
    expect(normalizeFgoCalendar("KR", "2100-12", [newYear], []).entries).toHaveLength(1);
  });

  it("shows sentinel and unknown end dates only in their starting month", () => {
    for (const endedAt of [1893423600, 0, event.startedAt - 1, event.startedAt + 371 * 86400]) {
      const row = { ...event, endedAt };
      expect(normalizeFgoCalendar("KR", "2026-10", [row], []).entries[0].endAt).toBeNull();
      expect(normalizeFgoCalendar("KR", "2026-11", [row], []).entries).toEqual([]);
    }
    const nearSentinel = { ...event, startedAt: seconds("2029-12-01T12:00:00+09:00"), endedAt: 1893423600 };
    expect(normalizeFgoCalendar("JP", "2029-12", [nearSentinel], []).entries[0].endAt).toBeNull();
  });

  it("excludes friendship summons and keeps paid special summons distinguishable", () => {
    const data = normalizeFgoCalendar("KR", "2026-10", [], [pickup, { ...pickup, id: 2, type: "chargeStone" }, { ...pickup, id: 3, type: "friendPoint" }]);
    expect(data.entries.map((row) => row.summonType)).toEqual(["chargeStone", "stone"]);
  });

  it("keeps unknown servant lists empty instead of inferring featured servants", () => {
    expect(normalizeFgoCalendar("JP", "2026-10", [], [{ ...pickup, featuredSvtIds: [] }]).entries[0].servantIds).toEqual([]);
  });

  it.each([
    [{}, [pickup]],
    [[{ ...event, startedAt: event.startedAt * 1000 }], [pickup]],
    [[{ ...event, endedAt: -1 }], [pickup]],
    [[{ ...event, id: "80520" }], [pickup]],
    [[event], [{ ...pickup, type: "limited" }]],
    [[event], [{ ...pickup, featuredSvtIds: ["501900"] }]],
    [[event], [{ ...pickup, imageId: -1 }]],
    [[event], [{ ...pickup, featuredSvtIds: undefined }]],
  ])("reports malformed external records as upstream failures", (events, gachas) => {
    expect(() => normalizeFgoCalendar("KR", "2026-10", events, gachas)).toThrow(expect.objectContaining({ status: 502, code: "FGO_DATA_UNAVAILABLE" }));
  });

  it("bounds dense months and explains omitted entries", () => {
    const rows = Array.from({ length: 201 }, (_, index) => ({ ...event, id: index + 1 }));
    const result = normalizeFgoCalendar("KR", "2026-10", rows, []);
    expect(result.entries).toHaveLength(200);
    expect(result.notice).toContain("201건 중 시작일 순 200건");
  });

  it.each(["region=KR&month=2026-00", "region=KR&month=2026-13", "region=KR&month=1999-12", "region=KR&month=2101-01", "region=KR&month=2026-1", "region=KR&month=2026-10-01", "region=KR", "month=2026-10", "region=CN&month=2026-10", "region=KR&month=2026-10&month=2026-11", "region=KR&month=2026-10&url=https://evil.test"])("rejects invalid calendar query %s", (query) => {
    expect(() => parseFgoCalendarQuery(new URLSearchParams(query))).toThrow();
  });
});

describe("calendar data and banner requests", () => {
  it("fetches only the selected region, retaining upstream image data in the result", async () => {
    const fetch = requestData();
    const data = await getFgoCalendar("KR", "2026-10");
    expect(data.entries[0].image).toBe(image);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://api.atlasacademy.io/export/KR/basic_event.json",
      "https://api.atlasacademy.io/export/KR/nice_gacha.json",
      "https://api.atlasacademy.io/nice/KR/event/80520",
    ]);
    for (const [, options] of fetch.mock.calls) expect(options).toMatchObject({ redirect: "error", cache: "no-store", signal: expect.any(AbortSignal) });
    requestData([], [{ ...pickup, name: "日本サーバー", featuredSvtIds: [406000] }]);
    const jp = await getFgoCalendar("JP", "2026-10");
    expect(jp.entries[0]).toMatchObject({ title: "日本サーバー", servantIds: [406000], image: "https://static.atlasacademy.io/JP/SummonBanners/img_summon_83407.png", sourceUrl: "https://api.atlasacademy.io/nice/JP/gacha/50030851" });
  });

  it("does not fetch event details outside the KST month window", async () => {
    const fetch = requestData([{ ...event, startedAt: seconds("2026-11-01T00:00:00+09:00") }]);
    expect((await getFgoCalendar("KR", "2026-10")).entries).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([
    { id: 80520, banner: null, noticeBanner: image },
    { id: 80520, banner: image, noticeBanner: null },
  ])("accepts the documented nullable event banner variants", async (detail) => {
    requestData([event], [], detail);
    expect((await getFgoCalendar("KR", "2026-10")).entries[0].image).toBe(image);
  });

  it.each([
    { id: 1, banner: image },
    { id: 80520, banner: "https://evil.test/a.png" },
    { id: 80520, banner: "https://static.atlasacademy.io/JP/Banner/event.png" },
    { id: 80520, banner: "https://user@static.atlasacademy.io/KR/Banner/event.png" },
    { id: 80520, banner: "http://static.atlasacademy.io/KR/Banner/event.png" },
    { id: 80520, banner: "https://static.atlasacademy.io:8080/KR/Banner/event.png" },
  ])("keeps the schedule when event image identity or origin is invalid", async (detail) => {
    requestData([event], [], detail);
    const data = await getFgoCalendar("KR", "2026-10");
    expect(data.entries).toHaveLength(1);
    expect(data.entries[0]).toMatchObject({ endAt: "2026-11-05T14:59:59.000Z", image: null });
    expect(data.notice).toContain("배너 1건을 불러오지 못해");
  });

  it("bounds event image concurrency and counts to contain upstream fan-out", async () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({ ...event, id: index + 1 }));
    let active = 0; let peak = 0;
    const fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("basic_event")) return Response.json(rows);
      if (url.includes("nice_gacha")) return Response.json([]);
      active++; peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active--;
      return Response.json({ id: Number(url.split("/").at(-1)), banner: image });
    });
    vi.stubGlobal("fetch", fetch);
    const data = await getFgoCalendar("KR", "2026-10");
    expect(peak).toBe(4);
    expect(fetch).toHaveBeenCalledTimes(26);
    expect(data.entries).toHaveLength(30);
    expect(data.entries.filter((row) => row.image)).toHaveLength(24);
    expect(data.notice).toContain("배너는 최대 24건");
  });

  it("times out a banner without discarding its valid dates", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockImplementation((url) => url.includes("/nice/") ? new Promise(() => undefined) : Promise.resolve(Response.json(url.includes("basic_event") ? [event] : [])));
    vi.stubGlobal("fetch", fetch);
    const pending = getFgoCalendar("KR", "2026-10");
    await vi.advanceTimersByTimeAsync(15_000);
    const data = await pending;
    expect(data.entries[0].image).toBeNull();
    expect(data.entries[0].endAt).toBe("2026-11-05T14:59:59.000Z");
    expect(fetch.mock.calls[2][1]?.signal?.aborted).toBe(true);
  });

  it("rejects invalid direct calls before network access and propagates export failures", async () => {
    const fetch = requestData();
    await expect(getFgoCalendar("KR", "2026-13")).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValue(new Response("too big", { headers: { "content-length": "99999999" } }));
    await expect(getFgoCalendar("JP", "2026-10")).rejects.toMatchObject({ status: 502 });
  });
});
