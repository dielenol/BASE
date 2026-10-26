import "server-only";

import { unstable_cache } from "next/cache";
import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";
import { fetchJson } from "./atlas";
import type { FgoEventCeBonus, FgoEventCurrency, FgoEventData, FgoQuestData } from "./event-types";
import { FGO_REGIONS, type FgoRegion } from "./types";

const ATLAS = "https://api.atlasacademy.io";
const id = z.number().int().positive().max(2_147_483_647);
const count = z.number().int().nonnegative().max(2_000_000_000);
const label = z.string().max(20_000);
const time = z.number().int().nonnegative().max(9_999_999_999);
const image = z.string().url().max(2083).refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "static.atlasacademy.io" && !url.username && !url.password && !url.port;
});
const trait = z.object({ id: z.number().int(), name: z.string().max(500) });
const item = z.object({ id: z.number().int().nonnegative().max(2_147_483_647), name: label, icon: image, individuality: z.array(trait).max(300).default([]), type: label.optional(), eventId: count.optional() });
const shop = z.object({
  id, name: label, detail: label, payType: label, cost: z.object({ item, amount: count }),
  consumes: z.array(z.object({ type: label, objectId: z.number().int().nonnegative(), num: count })).max(100).default([]), purchaseType: label, targetIds: z.array(id).max(100),
  setNum: count, limitNum: z.number().int().min(-1).max(2_000_000_000), image: image.nullish(),
  releaseConditions: z.array(z.object({ closedMessage: label.optional() })).max(100).default([]),
});
const event = z.object({ id, name: label, startedAt: time, endedAt: time, warIds: z.array(id).max(20), shop: z.array(shop).max(5000) });
const quest = z.object({
  id, name: label, type: label, afterClear: label, consumeType: label, consume: count,
  recommendLv: label, phases: z.array(id).max(100), openedAt: time, closedAt: time,
});
const war = z.object({ id, longName: label, spots: z.array(z.object({ name: label, quests: z.array(quest).max(2000) })).max(2000) });
const enemy = z.object({
  uniqueId: z.number().int(), name: label, svt: z.object({ id, className: label, face: image, attribute: label.nullish() }),
  hp: count, atk: count, lv: count, traits: z.array(trait).max(500),
  serverMod: z.object({ tdRate: z.number().finite().nonnegative().max(100_000).nullish() }).nullish(),
});
const phase = quest.extend({ phase: id, drops: z.array(z.object({
  type: label, objectId: id, num: count, runs: count,
  dropExpected: z.number().finite().nonnegative().max(1_000_000),
})).max(5000), stages: z.array(z.object({ wave: id, enemies: z.array(enemy).max(200) })).max(100) });

function unavailable() { return new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "FGO 이벤트 데이터를 불러오지 못했습니다."); }
function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) throw unavailable();
  return result.data;
}
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const queryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export function parseFgoEventQuery(params: URLSearchParams) {
  const value = z.object({ region: z.enum(FGO_REGIONS), id: queryId, equipId: queryId.optional() }).strict().parse(Object.fromEntries(params));
  if ([...params.keys()].length !== Object.keys(value).length) throw new PublicHttpError(400, "INVALID_INPUT", "조회 조건은 한 번씩 지정해 주세요.");
  return value;
}
export function parseFgoQuestQuery(params: URLSearchParams) {
  const value = z.object({ region: z.enum(FGO_REGIONS), id: queryId, phase: queryId.pipe(z.number().max(100)) }).strict().parse(Object.fromEntries(params));
  if ([...params.keys()].length !== 3) throw new PublicHttpError(400, "INVALID_INPUT", "서버, 퀘스트, 페이즈를 한 번씩 지정해 주세요.");
  return value;
}

export function normalizeFgoEvent(region: FgoRegion, rawEvent: unknown, rawWars: unknown[], rawItems: unknown[] = []): FgoEventData {
  const value = parse(event, rawEvent);
  const currencies = new Map<number, FgoEventCurrency>();
  const knownItems = new Map(value.shop.filter((row) => row.cost.item.id > 0).map((row) => [row.cost.item.id, row.cost.item]));
  for (const raw of rawItems) { const entry = parse(item, raw); if (entry.id > 0) knownItems.set(entry.id, entry); }
  const costsFor = (row: z.infer<typeof shop>) => row.payType === "commonConsume"
    ? row.consumes.map((entry) => ({ currencyId: entry.objectId, unitCost: entry.num }))
    : [{ currencyId: row.cost.item.id, unitCost: row.cost.amount }];
  const supported = value.shop.filter((row) => row.payType === "commonConsume"
    ? row.consumes.length > 0 && row.consumes.every((entry) => entry.type === "item" && entry.num > 0 && knownItems.has(entry.objectId))
    : ["eventItem", "item"].includes(row.payType) && row.consumes.length === 0 && row.cost.amount > 0);
  for (const row of supported) for (const cost of costsFor(row)) {
    const entry = knownItems.get(cost.currencyId)!;
    currencies.set(entry.id, { id: entry.id, name: entry.name, icon: entry.icon, traits: entry.individuality.map((trait) => trait.id) });
  }
  for (const entry of knownItems.values()) if (entry.type === "eventPoint" && entry.eventId === value.id) {
    currencies.set(entry.id, { id: entry.id, name: entry.name, icon: entry.icon, traits: entry.individuality.map((trait) => trait.id), kind: "point" });
  }
  const quests: FgoEventData["quests"] = [];
  for (const raw of rawWars) {
    const data = parse(war, raw);
    if (!value.warIds.includes(data.id)) throw unavailable();
    for (const spot of data.spots) for (const row of spot.quests) {
      if (row.afterClear !== "repeatLast" || row.consumeType !== "ap" || row.consume <= 0 || !row.phases.length) continue;
      quests.push({ id: row.id, name: row.name, location: `${data.longName.replaceAll("\n", " ")} · ${spot.name}`, ap: row.consume, recommendLevel: row.recommendLv, phases: row.phases, openedAt: iso(row.openedAt), closedAt: iso(row.closedAt) });
    }
  }
  return {
    region, id: value.id, name: value.name, startAt: iso(value.startedAt), endAt: iso(value.endedAt),
    currencies: [...currencies.values()], quests: [...new Map(quests.map((row) => [row.id, row])).values()],
    shop: supported.map((row) => ({ ...(row.payType === "commonConsume" ? { costs: costsFor(row) } : {}), id: row.id, name: row.name, detail: row.detail, currencyId: costsFor(row)[0].currencyId, unitCost: costsFor(row)[0].unitCost, quantity: row.setNum, limit: row.limitNum, rewardType: row.purchaseType, rewardIds: row.targetIds, rewardIcon: row.image ?? null, conditions: row.releaseConditions.map((condition) => condition.closedMessage || "교환에 개방 조건이 있습니다.") })),
    sourceUrl: `${ATLAS}/nice/${region}/event/${value.id}`,
    notice: `게임 데이터의 반복 퀘스트와 상점입니다. 계정별 개방·구매 이력은 확인하지 않으며 교환 횟수를 직접 입력합니다. 조건부·고난도 퀘스트가 포함될 수 있습니다.${supported.length < value.shop.length ? ` AP 결제·화폐 자료 누락 등 계산할 수 없는 상점 ${value.shop.length - supported.length}건은 계산에서 제외했습니다.` : ""}`,
  };
}

const getPointItems = unstable_cache(async (region: FgoRegion) => {
  return parse(z.array(item).max(2000), await fetchJson(`${ATLAS}/nice/${region}/item/search?type=eventPoint`, 4_000_000, false));
}, ["fgo-event-point-items-v1"], { revalidate: 3600 });

export const getFgoEvent = unstable_cache(async (region: FgoRegion, eventId: number): Promise<FgoEventData> => {
  z.enum(FGO_REGIONS).parse(region); id.parse(eventId);
  const raw = await fetchJson(`${ATLAS}/nice/${region}/event/${eventId}`, 8_000_000, false);
  const value = parse(event, raw);
  if (value.id !== eventId) throw unavailable();
  // Events normally have one war; keep requests bounded even for unusual payloads.
  const wars = [];
  for (const warId of value.warIds) wars.push(await fetchJson(`${ATLAS}/nice/${region}/war/${warId}`, 12_000_000, false));
  const items = [];
  // Point metadata is supplementary; missing metadata must not hide an otherwise usable shop.
  try { items.push(...await getPointItems(region)); } catch { /* Manual point planning remains available. */ }
  const known = new Set([...value.shop.map((row) => row.cost.item.id), ...items.map((entry) => entry.id)].filter((itemId) => itemId > 0));
  const missing = [...new Set(value.shop.flatMap((row) => row.payType === "commonConsume" ? row.consumes.filter((entry) => entry.type === "item" && !known.has(entry.objectId)).map((entry) => entry.objectId) : []))];
  for (let offset = 0; offset < Math.min(missing.length, 100); offset += 4) {
    const batch = await Promise.allSettled(missing.slice(offset, Math.min(offset + 4, 100)).map(async (itemId) => {
      const entry = parse(item, await fetchJson(`${ATLAS}/nice/${region}/item/${itemId}`, 500_000, false));
      return entry.id === itemId && entry.id > 0 ? entry : null;
    }));
    for (const result of batch) if (result.status === "fulfilled" && result.value) items.push(result.value);
    // Incomplete compound costs are excluded with a notice, never partially charged.
  }
  return normalizeFgoEvent(region, raw, wars, items);
}, ["fgo-event-v2"], { revalidate: 3600 });

export function normalizeFgoQuest(region: FgoRegion, sourceRegion: FgoRegion, raw: unknown): FgoQuestData {
  const value = parse(phase, raw);
  return {
    region, sourceRegion, id: value.id, phase: value.phase, name: value.name, ap: value.consume, recommendLevel: value.recommendLv,
    waves: value.stages.map((stage) => ({ wave: stage.wave, enemies: stage.enemies.map((row) => ({ id: row.uniqueId, name: row.name, className: row.svt.className, hp: row.hp, atk: row.atk, level: row.lv, face: row.svt.face, attribute: row.svt.attribute ?? null, npRate: row.serverMod?.tdRate == null ? null : row.serverMod.tdRate / 10, traits: row.traits })) })),
    drops: value.drops.filter((row) => row.runs > 0).map((row) => ({ type: row.type, itemId: row.objectId, quantity: row.num, expectedStacks: row.dropExpected, samples: row.runs })),
    sourceUrl: `${ATLAS}/nice/${sourceRegion}/quest/${value.id}/${value.phase}`,
    notice: `${sourceRegion !== region ? "일본 서버의 동일 퀘스트 전투·드롭 통계를 참고합니다. 서버별 차이가 있을 수 있습니다. " : ""}공개 표본의 묶음 드롭 기대값이며 결과를 보장하지 않습니다. 적 구성 변형·특수 기믹·계정 개방 조건은 별도 확인하세요.`,
  };
}

export const getFgoQuest = unstable_cache(async (region: FgoRegion, questId: number, questPhase: number): Promise<FgoQuestData> => {
  z.enum(FGO_REGIONS).parse(region); id.parse(questId); id.max(100).parse(questPhase);
  const raw = await fetchJson(`${ATLAS}/nice/${region}/quest/${questId}/${questPhase}`, 12_000_000, false);
  let result = normalizeFgoQuest(region, region, raw);
  if (result.id !== questId || result.phase !== questPhase) throw unavailable();
  if (region === "KR" && (!result.drops.length || !result.waves.some((wave) => wave.enemies.length))) {
    try {
      const fallback = normalizeFgoQuest(region, "JP", await fetchJson(`${ATLAS}/nice/JP/quest/${questId}/${questPhase}`, 12_000_000, false));
      if (fallback.id === questId && fallback.phase === questPhase && fallback.waves.some((wave) => wave.enemies.length)) result = { ...fallback, name: result.name, ap: result.ap, recommendLevel: result.recommendLevel };
    } catch { /* Regional metadata remains usable when the reference source is unavailable. */ }
  }
  return result;
}, ["fgo-quest-v1"], { revalidate: 3600 });

const ce = z.object({ id, type: z.literal("servantEquip"), name: label, extraAssets: z.object({ faces: z.object({ equip: z.record(z.string(), image).optional() }).optional() }), skills: z.array(z.object({
  condLimitCount: count, functions: z.array(z.object({ funcType: label, svals: z.array(z.object({ EventId: count.optional(), Individuality: z.number().int().optional(), AddCount: count.optional(), RateCount: count.optional() })).max(100) })).max(100),
})).max(200) });
export function normalizeFgoEventCe(raw: unknown, eventId: number, currencies: FgoEventCurrency[]): FgoEventCeBonus[] {
  const value = parse(ce, raw);
  const bonuses = new Map<string, FgoEventCeBonus>();
  for (const skill of value.skills) for (const fn of skill.functions) {
    if (!["eventDropUp", "eventPointUp"].includes(fn.funcType) || ![0, 4].includes(skill.condLimitCount)) continue;
    for (const vals of fn.svals) {
      const percent = fn.funcType === "eventPointUp";
      const amount = percent ? vals.RateCount === undefined ? undefined : vals.RateCount / 10 : vals.AddCount;
      if (vals.EventId !== eventId || vals.Individuality === undefined || amount === undefined) continue;
      const currency = currencies.find((entry) => entry.traits.includes(vals.Individuality!));
      if (!currency) continue;
      const key = `${currency.id}:${percent ? "percent" : "flat"}`;
      const bonus = bonuses.get(key) ?? { ...(percent ? { kind: "percent" as const } : {}), equipId: value.id, name: value.name, face: Object.values(value.extraAssets.faces?.equip ?? {})[0] ?? "", itemId: currency.id, normal: 0, maxLimitBreak: 0 };
      if (skill.condLimitCount === 4) bonus.maxLimitBreak = Math.max(bonus.maxLimitBreak, amount);
      else bonus.normal = Math.max(bonus.normal, amount);
      bonuses.set(key, bonus);
    }
  }
  return [...bonuses.values()];
}
export const getFgoEventCe = unstable_cache(async (region: FgoRegion, eventId: number, equipId: number) => {
  z.enum(FGO_REGIONS).parse(region); id.parse(eventId); id.parse(equipId);
  const [data, raw] = await Promise.all([getFgoEvent(region, eventId), fetchJson(`${ATLAS}/nice/${region}/equip/${equipId}`, 4_000_000, false)]);
  if (parse(ce, raw).id !== equipId) throw unavailable();
  return { bonuses: normalizeFgoEventCe(raw, eventId, data.currencies), notice: "아이템 특성과 이벤트 ID가 일치하는 개수·포인트 획득량(%) 보너스입니다. 드롭 발생률·적 출현률·공격력은 포함하지 않습니다. 적용되지 않은 조건과 다른 파티·서포트 보너스는 게임에서 확인하세요." };
}, ["fgo-event-ce-v2"], { revalidate: 3600 });
