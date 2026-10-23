import "server-only";

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";

import { fetchJson } from "./atlas";
import type { FgoCalendarData, FgoScheduleEntry } from "./calendar-types";
import { FGO_REGIONS, type FgoRegion } from "./types";

const ATLAS = "https://api.atlasacademy.io";
const HOUR = 3600;
const DAY = 86_400;
const MAX_ENTRIES = 200;
const MAX_EVENT_IMAGES = 24;
const PERMANENT_ENDS = new Set([1_893_423_600, 1_909_062_000, 1_911_653_999, 1_924_959_599]);
const id = z.number().int().positive().max(2_147_483_647);
// Reject millisecond timestamps and unsafe dates before formatting upstream data.
const timestamp = z.number().int().nonnegative().max(9_999_999_999);
const title = z.string().min(1).max(500);
const monthSchema = z.string().regex(/^(20\d{2}|2100)-(0[1-9]|1[0-2])$/);
const querySchema = z.object({ region: z.enum(FGO_REGIONS), month: monthSchema }).strict();
const eventsSchema = z.array(z.object({ id, name: title, startedAt: timestamp, endedAt: timestamp })).max(5000);
const gachasSchema = z.array(z.object({
  id, name: title, imageId: id, type: z.enum(["stone", "chargeStone", "friendPoint"]),
  openedAt: timestamp, closedAt: timestamp, featuredSvtIds: z.array(id).max(500),
})).max(10_000);
type CalendarIndex = {
  fetchedAt: string;
  events: z.infer<typeof eventsSchema>;
  gachas: z.infer<typeof gachasSchema>;
};

function unavailable() {
  return new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "FGO 일정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
}

export function parseFgoCalendarQuery(params: URLSearchParams) {
  // Object.fromEntries alone silently accepts duplicate parameters.
  const value = querySchema.parse(Object.fromEntries(params));
  if ([...params.keys()].length !== 2) throw new PublicHttpError(400, "INVALID_INPUT", "서버와 조회 월을 한 번씩 지정해 주세요.");
  return value;
}

function parseIndex(events: unknown, gachas: unknown, now: number): CalendarIndex {
  const parsedEvents = eventsSchema.safeParse(events);
  const parsedGachas = gachasSchema.safeParse(gachas);
  if (!parsedEvents.success || !parsedGachas.success) throw unavailable();
  const index = {
    fetchedAt: new Date(now).toISOString(),
    events: parsedEvents.data,
    gachas: parsedGachas.data.filter((row) => row.type !== "friendPoint"),
  };
  // Cache only the compact validated index, never the large raw export response.
  if (new TextEncoder().encode(JSON.stringify(index)).byteLength > 1_800_000) throw unavailable();
  return index;
}

function monthWindow(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    start: Date.UTC(year, monthNumber - 1, 1) / 1000 - 9 * HOUR,
    end: Date.UTC(year, monthNumber, 1) / 1000 - 9 * HOUR,
  };
}

function calendarFromIndex(region: FgoRegion, month: string, index: CalendarIndex): FgoCalendarData {
  const window = monthWindow(month);
  const entries: FgoScheduleEntry[] = [];
  function append(kind: "event" | "pickup", rowId: number, name: string, start: number, end: number, image: string | null, servantIds: number[], summonType: FgoScheduleEntry["summonType"]) {
    // Permanent and sentinel ranges are introductions, not multi-year calendar bars.
    const finite = end > start && end - start <= 370 * DAY && !PERMANENT_ENDS.has(end);
    if (start <= 0 || start >= window.end || (finite ? end < window.start : start < window.start)) return;
    entries.push({
      id: `${kind}:${rowId}`, kind, title: name.replace(/\s+/g, " ").trim(),
      startAt: new Date(start * 1000).toISOString(), endAt: finite ? new Date(end * 1000).toISOString() : null,
      confidence: "confirmed", source: "atlas", sourceUrl: `${ATLAS}/nice/${region}/${kind === "pickup" ? "gacha" : "event"}/${rowId}`,
      image, servantIds: [...new Set(servantIds)], summonType,
    });
  }
  for (const event of index.events) append("event", event.id, event.name, event.startedAt, event.endedAt, null, [], null);
  for (const gacha of index.gachas) append("pickup", gacha.id, gacha.name, gacha.openedAt, gacha.closedAt,
    `https://static.atlasacademy.io/${region}/SummonBanners/img_summon_${gacha.imageId}.png`, gacha.featuredSvtIds, gacha.type);
  entries.sort((left, right) => left.startAt.localeCompare(right.startAt) || left.id.localeCompare(right.id));
  const notice = "선택한 서버의 Atlas Academy 게임 데이터에 확인된 일정입니다. 공식 공지 확인을 뜻하지 않으며 변경될 수 있습니다. 모든 월·날짜는 한국/일본 시간(UTC+9) 기준입니다. 미공개 미래 일정과 픽업 예장은 제공하지 않으며, 서번트 정보가 비어 있으면 외부 데이터에서 확인되지 않은 상태입니다. 종료일 미확인·상시 일정은 시작 월에만 표시합니다.";
  return {
    region, month, fetchedAt: index.fetchedAt, entries: entries.slice(0, MAX_ENTRIES),
    notice: notice + (entries.length > MAX_ENTRIES ? ` 이달 ${entries.length}건 중 시작일 순 ${MAX_ENTRIES}건만 표시합니다.` : ""),
  };
}

export function normalizeFgoCalendar(region: FgoRegion, month: string, events: unknown, gachas: unknown, now = Date.now()): FgoCalendarData {
  querySchema.parse({ region, month });
  return calendarFromIndex(region, month, parseIndex(events, gachas, now));
}

const getCalendarIndex = unstable_cache(async (region: FgoRegion): Promise<CalendarIndex> => {
  const [events, gachas] = await Promise.all([
    fetchJson(`${ATLAS}/export/${region}/basic_event.json`, 2_000_000, false),
    fetchJson(`${ATLAS}/export/${region}/nice_gacha.json`, 8_000_000, false),
  ]);
  return parseIndex(events, gachas, Date.now());
}, ["fgo-calendar-index-v1"], { revalidate: HOUR });

const getEventImage = unstable_cache(async (region: FgoRegion, eventId: number): Promise<string | null> => {
  const image = z.string().url().max(2000).refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "static.atlasacademy.io" && !url.username && !url.password && !url.port && url.pathname.startsWith(`/${region}/`);
  });
  const result = z.object({ id, banner: image.nullish(), noticeBanner: image.nullish() }).safeParse(
    await fetchJson(`${ATLAS}/nice/${region}/event/${eventId}`, 4_000_000, false),
  );
  if (!result.success || result.data.id !== eventId) throw unavailable();
  return result.data.banner ?? result.data.noticeBanner ?? null;
}, ["fgo-calendar-event-image-v1"], { revalidate: HOUR });

export async function getFgoCalendar(region: FgoRegion, month: string): Promise<FgoCalendarData> {
  querySchema.parse({ region, month });
  const data = calendarFromIndex(region, month, await getCalendarIndex(region));
  const events = data.entries.filter((entry) => entry.kind === "event");
  const requested = events.slice(0, MAX_EVENT_IMAGES);
  let cursor = 0;
  let failures = 0;
  await Promise.all(Array.from({ length: Math.min(4, requested.length) }, async () => {
    while (cursor < requested.length) {
      const entry = requested[cursor++];
      try { entry.image = await getEventImage(region, Number(entry.id.slice("event:".length))); }
      catch { failures++; }
    }
  }));
  if (events.length > MAX_EVENT_IMAGES) data.notice += ` 이벤트 배너는 최대 ${MAX_EVENT_IMAGES}건까지 조회하며 나머지는 일정만 표시합니다.`;
  if (failures) data.notice += ` 이벤트 배너 ${failures}건을 불러오지 못해 일정만 표시합니다.`;
  return data;
}
