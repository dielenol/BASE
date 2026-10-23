import "server-only";
import { unstable_cache } from "next/cache";
import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";
import { fetchJson } from "./atlas";
import { FGO_REGIONS, type FgoKind, type FgoRegion } from "./types";
import type { FgoAdvancedData, FgoAdvancedEntity } from "./advanced-types";

const text = z.string().max(20_000);
const short = z.string().max(500);
const functionSchema = z.object({ funcType: short, buffs: z.array(z.object({ type: short })).max(100).default([]) });
const skill = z.object({ condLimitCount: z.number().int().optional(), detail: text.optional(), functions: z.array(functionSchema).max(300).default([]) });
const row = z.object({
  id: z.number().int().positive().max(2_147_483_647), type: short,
  attribute: short.optional(), traits: z.array(z.object({ id: z.number().int(), name: short })).max(200).default([]),
  skills: z.array(skill).max(200).default([]), classPassive: z.array(skill).max(200).default([]),
  noblePhantasms: z.array(skill.extend({ card: z.union([z.string(), z.number()]).optional() })).max(100).default([]),
});
const cards: Record<string, string> = { "1": "Arts", "2": "Buster", "3": "Quick" };

export function normalizeFgoAdvanced(region: FgoRegion, servants: unknown, equips: unknown): FgoAdvancedData {
  function normalize(raw: unknown, kind: FgoKind): FgoAdvancedEntity[] {
    const parsed = z.array(row).max(kind === "servant" ? 3000 : 10_000).safeParse(raw);
    if (!parsed.success) throw new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "고급 도감 데이터를 불러오지 못했습니다.");
    return parsed.data.filter((value) => kind === "servant" ? ["normal", "heroine"].includes(value.type) : value.type === "servantEquip").map((value) => ({
      id: value.id, kind, attribute: value.attribute ?? "", traits: value.traits,
      npCards: [...new Set(value.noblePhantasms.flatMap((np) => cards[String(np.card)] ? [cards[String(np.card)]] : []))],
      effects: [...new Set([...value.skills, ...value.classPassive, ...value.noblePhantasms].flatMap((entry) => entry.functions.flatMap((fn) => [fn.funcType, ...fn.buffs.map((buff) => buff.type)])))].sort(),
      normalEffect: kind === "equip" ? value.skills.filter((s) => s.condLimitCount === 0).map((s) => s.detail ?? "").join(" / ").slice(0, 600) : "",
      mlbEffect: kind === "equip" ? value.skills.filter((s) => s.condLimitCount === 4).map((s) => s.detail ?? "").join(" / ").slice(0, 600) : "",
    }));
  }
  return { region, entries: [...normalize(servants, "servant"), ...normalize(equips, "equip")], notice: "강화 전·후와 변형 중 하나라도 해당 효과가 있으면 표시합니다. 보유 계정의 강화 완료 여부나 발동 조건을 판정하지 않습니다. 예장 효과는 일반 / 최대해방을 구분하며 긴 설명은 상세 보기에서 확인하세요." };
}

export function parseFgoAdvancedQuery(params: URLSearchParams) {
  if (params.size !== 1) throw new PublicHttpError(400, "INVALID_INPUT", "서버를 확인하세요.");
  return z.object({ region: z.enum(FGO_REGIONS) }).strict().parse(Object.fromEntries(params));
}

// Full nice exports are too large for Next's fetch cache. Cache only normalized searchable fields.
export const getFgoAdvanced = unstable_cache(async (region: FgoRegion) => {
  z.enum(FGO_REGIONS).parse(region);
  const [servants, equips] = await Promise.all([
    fetchJson(`https://api.atlasacademy.io/export/${region}/nice_servant.json`, 100_000_000, false),
    fetchJson(`https://api.atlasacademy.io/export/${region}/nice_equip.json`, 40_000_000, false),
  ]);
  return normalizeFgoAdvanced(region, servants, equips);
}, ["fgo-advanced-index-v1"], { revalidate: 3600 });
