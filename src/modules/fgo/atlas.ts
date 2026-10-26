import "server-only";

import { unstable_cache } from "next/cache";
import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";

import { FGO_REGIONS, type FgoCatalog, type FgoCost, type FgoDetail, type FgoEntity, type FgoFarmData, type FgoFarmQuest, type FgoKind, type FgoRegion } from "./types";

const ATLAS = "https://api.atlasacademy.io";
// https://github.com/atlasacademy/apps/blob/master/packages/api-connector/src/Enum/Card.ts
const cardLabels = new Map([["1", "Arts"], ["2", "Buster"], ["3", "Quick"], ["4", "Extra"]]);
export const FGO_DROP_SOURCE = "https://raw.githubusercontent.com/chaldea-center/chaldea-data/main/dist/dropData.json";
const positiveId = z.number().int().positive().max(2_147_483_647);
const amount = z.number().int().nonnegative().max(2_000_000_000);
const text = z.string().max(500);
const image = z.string().max(2000).url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "static.atlasacademy.io" && !url.username && !url.password && !url.port;
});
const itemSchema = z.object({ id: positiveId, name: text, icon: image });
const costSchema = z.object({ items: z.array(z.object({ item: itemSchema, amount })).max(32), qp: amount });
const costMap = z.record(z.string().regex(/^\d{1,2}$/), costSchema).refine((value) => Object.keys(value).length <= 16);
const baseSchema = z.object({ id: positiveId, collectionNo: positiveId, name: text, type: z.string(), rarity: z.number().int().min(0).max(5), className: text.optional(), face: image, atkMax: amount, hpMax: amount });
const skillSchema = z.object({ name: text, detail: z.string().max(20_000).optional(), icon: image.optional() });
const detailSchema = baseSchema.extend({
  lvMax: z.number().int().min(1).max(120).optional(),
  expGrowth: z.array(amount).min(1).max(120).refine((rows) => rows[0] === 0 && rows.every((value, index) => index === 0 || value >= rows[index - 1])).optional(),
  limits: z.array(z.object({ limitCount: z.number().int().min(0).max(4), lvMax: z.number().int().min(1).max(120) })).max(5).optional(),
  ascensionAdd: z.object({ lvMax: z.object({ ascension: z.record(z.string().regex(/^[0-4]$/), z.number().int().min(1).max(120)) }).optional() }).optional(),
  face: image.optional(),
  extraAssets: z.object({ charaGraph: z.record(z.string(), z.record(z.string(), image)).optional(), faces: z.record(z.string(), z.record(z.string(), image)).optional() }),
  skills: z.array(skillSchema).max(200).optional(),
  noblePhantasms: z.array(z.object({ name: text, detail: z.string().max(20_000).optional(), card: text.optional() })).max(100).optional(),
  ascensionMaterials: costMap.optional(), skillMaterials: costMap.optional(), appendSkillMaterials: costMap.optional(),
  coin: z.object({ item: itemSchema }).optional(),
  appendPassive: z.array(z.object({ num: z.number().int(), unlockMaterials: z.array(z.object({ item: itemSchema, amount })).max(32).optional() })).max(50).optional(),
});

function externalError() { return new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "FGO 외부 데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."); }
function parseExternal<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw externalError();
  return result.data;
}
export function parseFgoRegion(value: string | null): FgoRegion {
  return z.enum(FGO_REGIONS).parse(value);
}
export function parseFgoDetailQuery(params: URLSearchParams) {
  return z.object({ region: z.enum(FGO_REGIONS), kind: z.enum(["servant", "equip"]), id: z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(positiveId) }).parse(Object.fromEntries(params));
}

/** Every caller constructs a fixed origin/path; redirects are rejected, never proxied. */
export async function fetchJson(url: string, maxBytes = 4_000_000, cache = true): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { signal: controller.signal, redirect: "error", ...(cache ? { next: { revalidate: 3600 } } : { cache: "no-store" as const }) });
        if (!response.ok || Number(response.headers.get("content-length")) > maxBytes || !response.body) throw externalError();
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;
        try {
          while (true) {
            const chunk = await reader.read();
            if (chunk.done) break;
            size += chunk.value.byteLength;
            if (size > maxBytes) { controller.abort(); throw externalError(); }
            chunks.push(chunk.value);
          }
        } finally { reader.releaseLock(); }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(externalError()); }, 15_000); }),
    ]);
  } catch { throw externalError(); }
  finally { clearTimeout(timer); }
}

function entity(value: z.infer<typeof baseSchema>, kind: FgoKind): FgoEntity {
  return { id: value.id, collectionNo: value.collectionNo, name: value.name, kind, rarity: value.rarity, className: value.className ?? "", face: value.face, atkMax: value.atkMax, hpMax: value.hpMax };
}
export function normalizeFgoCatalog(region: FgoRegion, servants: unknown, equips: unknown, items: unknown): FgoCatalog {
  const servantRows = parseExternal(z.array(baseSchema).max(3000), servants);
  const equipRows = parseExternal(z.array(baseSchema).max(10_000), equips);
  return { region, fetchedAt: new Date().toISOString(),
    servants: servantRows.filter((row) => row.type === "normal" || row.type === "heroine").map((row) => entity(row, "servant")),
    equips: equipRows.filter((row) => row.type === "servantEquip").map((row) => entity(row, "equip")),
    items: parseExternal(z.array(itemSchema.extend({ uses: z.array(z.string()).max(50).optional() })).max(20_000), items)
      .filter((item) => item.id === 7999 || item.uses?.some((use) => ["ascension", "skill", "appendSkill"].includes(use)))
      .map(({ id, name, icon }) => ({ id, name, icon })),
  };
}
export async function getFgoCatalog(region: FgoRegion): Promise<FgoCatalog> {
  z.enum(FGO_REGIONS).parse(region);
  const [servants, equips, items] = await Promise.all([
    fetchJson(`${ATLAS}/export/${region}/basic_servant.json`), fetchJson(`${ATLAS}/export/${region}/basic_equip.json`), fetchJson(`${ATLAS}/export/${region}/nice_item.json`),
  ]);
  return normalizeFgoCatalog(region, servants, equips, items);
}
const grailCostsSchema = z.record(z.string().regex(/^[0-5]$/), z.record(z.string().regex(/^([1-9]|1\d|20)$/), z.object({ qp: amount, addLvMax: z.number().int().min(1).max(60) })));
export function normalizeFgoDetail(raw: unknown, kind: FgoKind, rawGrailCosts?: unknown): FgoDetail {
  const value = parseExternal(detailSchema, raw);
  if (!(kind === "servant" ? ["normal", "heroine"].includes(value.type) : value.type === "servantEquip")) throw externalError();
  const face = value.face ?? Object.values(value.extraAssets.faces?.ascension ?? value.extraAssets.faces?.equip ?? {})[0];
  if (!face) throw externalError();
  const illustrations = Object.entries(value.extraAssets.charaGraph ?? {}).flatMap(([group, urls]) => Object.entries(urls).map(([index, url]) => ({ label: group === "ascension" ? `영기재림 ${index}` : group === "equip" ? "개념예장 일러스트" : `영의 ${index}`, url }))).slice(0, 64);
  const coin = value.coin ? { ...value.coin.item, name: `${value.name} · ${value.coin.item.name}` } : undefined;
  const appendUnlockMaterials: Record<string, FgoCost> = {};
  for (const passive of value.appendPassive ?? []) {
    if (passive.num >= 100 && passive.num <= 104 && passive.unlockMaterials?.length) appendUnlockMaterials[String(passive.num - 100)] = {
      items: passive.unlockMaterials.map((cost) => ({ ...cost, item: cost.item.id === coin?.id ? coin : cost.item })), qp: 0,
    };
  }
  return { ...entity({ ...value, face }, kind), illustrations,
    skills: (value.skills ?? []).map((skill) => ({ name: skill.name, detail: skill.detail ?? "", icon: skill.icon ?? "" })),
    noblePhantasms: (value.noblePhantasms ?? []).map((np) => ({ name: np.name, detail: np.detail ?? "", card: np.card ? cardLabels.get(np.card) ?? `기타 (${np.card})` : "미상" })),
    ascensionMaterials: value.ascensionMaterials ?? {}, skillMaterials: value.skillMaterials ?? {}, appendSkillMaterials: value.appendSkillMaterials ?? {},
    coin, appendUnlockMaterials,
    ...(value.expGrowth && value.lvMax ? { training: {
      expGrowth: value.expGrowth, maxLevel: value.lvMax,
      ascensionMaxLevels: value.ascensionAdd?.lvMax?.ascension ?? Object.fromEntries((value.limits ?? []).map((limit) => [String(limit.limitCount), limit.lvMax])),
      ...(rawGrailCosts === undefined || value.type !== "normal" ? {} : { grailCosts: parseExternal(grailCostsSchema, rawGrailCosts)[String(value.rarity)] }),
    } } : {}),
  };
}
export async function getFgoDetail(region: FgoRegion, kind: FgoKind, id: number): Promise<FgoDetail> {
  z.enum(FGO_REGIONS).parse(region); z.enum(["servant", "equip"]).parse(kind); positiveId.parse(id);
  const raw = await fetchJson(`${ATLAS}/nice/${region}/${kind}/${id}`);
  // Legacy fixtures without growth metadata remain readable; the planner reports absent data.
  const grails = kind === "servant" && typeof raw === "object" && raw !== null && "expGrowth" in raw
    ? await fetchJson(`${ATLAS}/export/${region}/NiceSvtGrailCost.json`) : undefined;
  const detail = normalizeFgoDetail(raw, kind, grails);
  if (detail.id !== id) throw externalError();
  return detail;
}

const questSchema = z.object({ id: positiveId, name: text, type: text, consumeType: text, consume: amount, afterClear: text, openedAt: amount, closedAt: amount });
const warsSchema = z.array(z.object({ eventId: amount, longName: text, spots: z.array(z.object({ name: text, quests: z.array(questSchema).max(5000) })).max(2000) })).max(1000);
const dropsSchema = z.object({ domusAurea: z.object({ itemIds: z.array(positiveId).max(1000), questIds: z.array(positiveId).max(5000), apCosts: z.array(amount).max(5000), runs: z.array(amount).max(5000), sparseMatrix: z.record(z.string().regex(/^\d{1,4}$/), z.record(z.string().regex(/^\d{1,4}$/), z.number().finite().nonnegative().max(10_000))) }) });
export function normalizeFgoFarming(region: FgoRegion, rawDrops: unknown, rawWars: unknown, now = Date.now()): FgoFarmData {
  const { domusAurea: data } = parseExternal(dropsSchema, rawDrops);
  const wars = parseExternal(warsSchema, rawWars);
  if (data.questIds.length !== data.runs.length || data.questIds.length !== data.apCosts.length) throw externalError();
  const quests = new Map<number, FgoFarmQuest>();
  const seconds = now / 1000;
  for (const war of wars) {
    if (war.eventId !== 0) continue;
    for (const spot of war.spots) for (const quest of spot.quests) {
      if (quest.type !== "free" || quest.consumeType !== "ap" || quest.afterClear !== "repeatLast" || quest.consume <= 0 || quest.openedAt > seconds || quest.closedAt <= seconds) continue;
      const index = data.questIds.indexOf(quest.id);
      if (index < 0 || data.runs[index] <= 0) continue;
      quests.set(index, { id: quest.id, name: quest.name, location: `${war.longName.replaceAll("\n", " ")} · ${spot.name}`, ap: quest.consume, runs: data.runs[index], drops: {}, sourceUrl: "https://github.com/chaldea-center/chaldea-data/blob/main/wiki/domus_aurea_drop_sheet.csv" });
    }
  }
  for (const [itemIndex, rates] of Object.entries(data.sparseMatrix)) {
    const itemId = data.itemIds[Number(itemIndex)];
    if (!itemId) throw externalError();
    for (const [questIndex, percent] of Object.entries(rates)) {
      if (Number(questIndex) >= data.questIds.length) throw externalError();
      const quest = quests.get(Number(questIndex));
      if (quest && percent > 0) quest.drops[String(itemId)] = percent / 100;
    }
  }
  return { region, sourceRegion: "JP", fetchedAt: new Date(now).toISOString(), quests: [...quests.values()].filter((quest) => Object.keys(quest.drops).length > 0), notice: "일본 Domus Aurea 표본 통계를 참고한 기대값입니다. 선택한 서버의 공개 데이터에 있는 상시 반복 퀘스트만 표시하며, 실제 개방 여부는 스토리 진행도에 따라 다릅니다. 드롭 보너스·AP 할인은 반영하지 않습니다." };
}

// Cache the small normalized result. Regional nice_war exports exceed Next's 2 MB fetch-cache limit.
export const getFgoFarming = unstable_cache(async (region: FgoRegion): Promise<FgoFarmData> => {
  z.enum(FGO_REGIONS).parse(region);
  const [drops, wars] = await Promise.all([fetchJson(FGO_DROP_SOURCE, 4_000_000), fetchJson(`${ATLAS}/export/${region}/nice_war.json`, 48_000_000, false)]);
  return normalizeFgoFarming(region, drops, wars);
}, ["fgo-regional-farming-v1"], { revalidate: 3600 });
