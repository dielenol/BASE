import "server-only";
import { z } from "zod";
import { PublicHttpError } from "@/lib/errors";
import { fetchJson } from "./atlas";
import { FGO_REGIONS, type FgoRegion } from "./types";
import type { FgoBattleCard, FgoBattleData, FgoBattleEffect, FgoBattleNp } from "./battle-types";
import { battleFunctionSchema, battleSkillSchema, functionRows, normalizeBattleEffect, normalizeBattleSkill } from "./battle-effects";

const id = z.number().int().positive().max(2_147_483_647);
const amount = z.number().int().nonnegative().max(2_000_000_000);
const npGains = z.array(amount).max(20);
const np = z.object({ id, name: z.string().max(500), card: z.string().max(20), npDistribution: z.array(amount).max(100).optional(), npSvts: z.array(z.object({ svtId: id, damage: z.array(amount).max(100) })).max(100).optional(), npGain: z.object({ np: npGains, arts: npGains.optional(), buster: npGains.optional(), quick: npGains.optional(), extra: npGains.optional() }), functions: z.array(battleFunctionSchema).max(100) });
const base = z.object({ id, name: z.string().max(500), type: z.string().max(100), atkGrowth: z.array(amount).min(1).max(120), skills: z.array(battleSkillSchema).max(200).default([]) });
const servantSchema = base.extend({ className: z.string().max(100), attribute: z.string().max(100), noblePhantasms: z.array(np).max(100), classPassive: z.array(battleSkillSchema).max(200).default([]), cards: z.array(z.string()).max(5).default([]), hitsDistribution: z.record(z.string(), z.array(amount).max(100)).default({}), cardDetails: z.record(z.string(), z.object({ hitsDistribution: z.array(amount).max(100), damageRate: amount.optional(), attackNpRate: amount.optional(), overwriteRates: z.array(z.unknown()).optional() })).default({}) });
const queryId = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(id);
export function parseFgoBattleQuery(params: URLSearchParams) {
  return z.object({ region: z.enum(FGO_REGIONS), servantId: queryId, craftEssenceId: queryId.optional() }).parse(Object.fromEntries(params));
}
const failure = () => new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "FGO 전투 데이터를 불러오지 못했습니다.");
function parse<T>(schema: z.ZodType<T>, value: unknown): T { const result = schema.safeParse(value); if (!result.success) throw failure(); return result.data; }
function normalizeNp(value: z.infer<typeof np>, servantId: number): FgoBattleNp {
  const damage = value.functions.filter((fn) => fn.funcType.startsWith("damageNp"));
  const func = damage[0];
  const rows = functionRows(func);
  const matrix = (key: "Value" | "Value2" | "Target" | "Correction", divisor = 1000) => rows.map((row) => Array.from({ length: 5 }, (_, index) => (row?.[index]?.[key] ?? 0) / divisor));
  const allRows = (test: (item: NonNullable<NonNullable<typeof func>["svals"]>[number]) => boolean) => rows.every((row) => row?.length === 5 && row.every(test));
  const singleTrait = ["damageNpIndividual", "damageNpStateIndividualFix", "damageNpAndOrCheckIndividuality"].includes(func?.funcType);
  const conditionGroups = func?.svals?.[0]?.AndOrCheckIndividualityList ?? (func?.svals?.[0]?.AndCheckIndividualityList ? [func.svals[0].AndCheckIndividualityList] : []);
  const specialDamage: FgoBattleNp["specialDamage"] = singleTrait ? { trait: func.svals?.[0]?.Target ?? 0, multipliers: matrix("Correction"), ...(func.funcType === "damageNpStateIndividualFix" ? { condition: "대상에게 부여된 상태 특성" } : func.funcType === "damageNpAndOrCheckIndividuality" ? { condition: conditionGroups.map((group) => group.map((trait) => `#${trait}`).join(" + ")).join(" 또는 ") } : {}) } : undefined;
  const specialValid = !specialDamage || (specialDamage.multipliers.every((row) => row.every((n) => n > 0)) && (func.funcType === "damageNpAndOrCheckIndividuality" ? conditionGroups.length > 0 && allRows((item) => item.Target !== undefined && JSON.stringify(item.AndOrCheckIndividualityList ?? [item.AndCheckIndividualityList ?? []]) === JSON.stringify(conditionGroups)) : specialDamage.trait !== 0 && allRows((item) => item.Target === specialDamage.trait)));
  const hpScaling: FgoBattleNp["hpScaling"] = ["damageNpHpratioLow", "damageNpHpratioHigh"].includes(func?.funcType) ? { direction: func.funcType === "damageNpHpratioLow" ? "low" : "high", additions: matrix("Target") } : undefined;
  const traitCount: FgoBattleNp["traitCount"] = func?.funcType === "damageNpIndividualSum" ? { target: func.svals?.[0]?.Target ?? 0, traits: func.svals?.[0]?.TargetList ?? [], bases: matrix("Value2"), increments: matrix("Correction"), maxCount: func.svals?.[0]?.ParamAddMaxCount ?? 0 } : undefined;
  const countValid = !traitCount || (traitCount.traits.length > 0 && [0, 1].includes(traitCount.target) && allRows((item) => item.Value2 !== undefined && item.Correction !== undefined && item.Target === traitCount.target && JSON.stringify(item.TargetList) === JSON.stringify(traitCount.traits) && (item.ParamAddMaxCount ?? 0) === traitCount.maxCount));
  const deaths = value.functions.filter((fn) => ["instantDeath", "forceInstantDeath"].includes(fn.funcType));
  const death = deaths[0];
  const deathValid = deaths.length === 0 || (deaths.length === 1 && death.funcType === "instantDeath" && death.funcTargetType === func?.funcTargetType && functionRows(death).every((row) => row?.length === 5 && row.every((item) => (item.IgnoreDeathRate ?? 0) === (death.svals?.[0]?.IgnoreDeathRate ?? 0))));
  const instantDeath: FgoBattleNp["instantDeath"] = death && deathValid ? { timing: value.functions.indexOf(death) < value.functions.indexOf(func) ? "before" : "after", rates: functionRows(death).map((row) => Array.from({ length: 5 }, (_, index) => (row?.[index]?.Rate ?? 1000) / 10)), ignoresDeathRate: death.svals?.[0]?.IgnoreDeathRate === 1 } : undefined;
  const distribution = value.npDistribution ?? value.npSvts?.find((svt) => svt.svtId === servantId)?.damage ?? [];
  const effects: FgoBattleEffect[] = [], effectWarnings: string[] = [];
  value.functions.forEach((fn, index) => {
    if (fn === func || (fn === death && deathValid)) return;
    const effect = normalizeBattleEffect(fn, `np:${value.id}:${index}`, index < value.functions.indexOf(func) ? "before" : "after");
    if (effect) effects.push(effect); else effectWarnings.push(`${fn.funcType} (${fn.funcTargetType})`);
  });
  const ordinary = damage.length === 1 && ["damageNp", "damageNpPierce", "damageNpIndividual", "damageNpStateIndividualFix", "damageNpAndOrCheckIndividuality", "damageNpHpratioLow", "damageNpHpratioHigh", "damageNpIndividualSum"].includes(func.funcType) && ["enemy", "enemyAll"].includes(func.funcTargetType);
  const damageKeys = new Set(["Rate", "Value", "Target", "Correction", "Value2", "TargetList", "ParamAddMaxCount", "AndCheckIndividualityList", "AndOrCheckIndividualityList", "IgnoreIndivUnreleaseable", "IncludeIgnoreIndividuality"]);
  const unconditionalDamage = func && allRows((item) => Object.keys(item).every((key) => damageKeys.has(key))) && !func.functvals.length && !func.funcquestTvals.length && !func.overWriteTvalsList.length && !func.funcGroup.length && !Object.keys(func.script).length;
  const multipliers = matrix("Value");
  const supported = !!(ordinary && unconditionalDamage && allRows((item) => (item.Rate ?? 1000) >= 1000) && specialValid && countValid && deathValid && (!hpScaling || allRows((item) => item.Target !== undefined && item.Target >= 0)) && ["1", "2", "3"].includes(value.card) && distribution.length > 0 && distribution.reduce((sum, hit) => sum + hit, 0) === 100 && multipliers.every((row) => row.every((n) => n > 0)) && value.npGain.np.length >= 5);
  return { id: value.id, name: value.name, card: value.card === "1" ? "arts" : value.card === "3" ? "quick" : "buster", target: func?.funcTargetType === "enemyAll" ? "all" : "single", multipliers, distribution, npGain: value.npGain.np.slice(0, 5), supported, ignoresDefense: func?.funcType === "damageNpPierce", effects, effectWarnings, ...(specialDamage ? { specialDamage } : {}), ...(hpScaling ? { hpScaling } : {}), ...(traitCount ? { traitCount } : {}), ...(instantDeath ? { instantDeath } : {}), warnings: [...(!supported ? ["이 보구의 피해 함수·스크립트 조건 또는 특수 즉사 조건은 계산할 수 없습니다."] : []), ...(specialDamage ? [`${specialDamage.condition || `특성 #${specialDamage.trait}`} 특공은 적별 적용 조건을 직접 확인해 선택하세요. 특공 버프와 별도로 곱합니다.`] : []), ...(hpScaling ? ["보구 사용자의 현재 HP 비율을 직접 입력하세요. 전투 중 HP 변화는 자동 추정하지 않습니다."] : []), ...(traitCount ? [`${traitCount.target === 1 ? "적" : "공격자"}의 조건 특성·상태 ${traitCount.traits.map((id) => `#${id}`).join(", ")} 개수를 직접 확인해 입력하세요.`] : []), ...(instantDeath ? [`${instantDeath.timing === "before" ? "피해 전" : "피해 후"} 즉사: 적 즉사율·즉사 내성을 확인하세요. 미확인·확률 즉사의 처치와 환급은 보장하지 않습니다.`] : []), ...(effectWarnings.length ? [`자동 적용하지 않는 보구 효과: ${effectWarnings.join(", ")}. 필요한 수치는 추가 수동 버프·충전에 반영하세요.`] : [])] };
}
export function normalizeFgoBattle(region: FgoRegion, rawServant: unknown, rawEquip: unknown = null): FgoBattleData {
  const servant = parse(servantSchema, rawServant);
  const equip = rawEquip === null ? null : parse(base, rawEquip);
  if (!["normal", "heroine"].includes(servant.type) || (equip && equip.type !== "servantEquip")) throw failure();
  const cardNames: Record<string, FgoBattleCard | "extra"> = { "1": "arts", "2": "buster", "3": "quick", "4": "extra" };
  const commandCards: NonNullable<FgoBattleData["servant"]["commandCards"]> = {};
  for (const [id, name] of Object.entries(cardNames)) {
    const detail = servant.cardDetails[id];
    const distribution = detail?.hitsDistribution ?? servant.hitsDistribution[id];
    const gain = servant.noblePhantasms.at(-1)?.npGain[name];
    // Target-count overrides and nonstandard command-card rates need an explicit model.
    if (distribution?.length && distribution.reduce((a, b) => a + b, 0) === 100 && gain?.length === 5 && !(detail?.overwriteRates?.length) && (detail?.damageRate ?? 1000) === 1000 && (detail?.attackNpRate ?? 1000) === 1000) commandCards[name] = { distribution, npGain: gain };
  }
  return { region, servant: { id: servant.id, name: servant.name, className: servant.className, attribute: servant.attribute, atkGrowth: servant.atkGrowth, noblePhantasms: servant.noblePhantasms.map((value) => normalizeNp(value, servant.id)), skills: [...servant.skills.map((skill) => normalizeBattleSkill(skill, "skill")), ...servant.classPassive.map((skill) => normalizeBattleSkill(skill, "passive"))], cards: servant.cards.flatMap((card) => cardNames[card] && cardNames[card] !== "extra" ? [cardNames[card] as FgoBattleCard] : []), commandCards }, equip: equip && { id: equip.id, name: equip.name, atkGrowth: equip.atkGrowth, skills: equip.skills.map((skill) => normalizeBattleSkill(skill, "equip")) }, sourceUrl: `https://api.atlasacademy.io/nice/${region}/servant/${servant.id}` };
}
export async function getFgoBattle(region: FgoRegion, servantId: number, craftEssenceId?: number): Promise<FgoBattleData> {
  z.enum(FGO_REGIONS).parse(region); id.parse(servantId); if (craftEssenceId !== undefined) id.parse(craftEssenceId);
  const [servant, equip] = await Promise.all([fetchJson(`https://api.atlasacademy.io/nice/${region}/servant/${servantId}`, 8_000_000), craftEssenceId ? fetchJson(`https://api.atlasacademy.io/nice/${region}/equip/${craftEssenceId}`, 4_000_000) : Promise.resolve(null)]);
  const result = normalizeFgoBattle(region, servant, equip);
  if (result.servant.id !== servantId || (craftEssenceId && result.equip?.id !== craftEssenceId)) throw failure();
  return result;
}
