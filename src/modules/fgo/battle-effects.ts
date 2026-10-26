import { z } from "zod";
import type { FgoBattleBuffs, FgoBattleCard, FgoBattleEffect, FgoBattleSetup, FgoBattleSkill } from "./battle-types";

const finite = z.number().finite().min(-2_000_000_000).max(2_000_000_000);
const trait = z.object({ id: z.number().int(), name: z.string().optional() });
export const battleValuesSchema = z.array(z.object({ Value: finite.optional(), Value2: finite.optional(), Rate: finite.optional(), Turn: finite.optional(), Count: finite.optional(), Target: finite.optional(), Correction: finite.optional(), IgnoreDeathRate: finite.optional(), TargetList: z.array(finite).max(100).optional(), ParamAddMaxCount: finite.optional(), AndCheckIndividualityList: z.array(finite).max(100).optional(), AndOrCheckIndividualityList: z.array(z.array(finite).max(100)).max(100).optional() }).passthrough()).max(20);
export const battleFunctionSchema = z.object({
  funcType: z.string().max(100), funcTargetType: z.string().max(100), funcTargetTeam: z.string().optional(),
  funcPopupText: z.string().max(500).optional(),
  svals: battleValuesSchema.optional(), svals2: battleValuesSchema.optional(), svals3: battleValuesSchema.optional(), svals4: battleValuesSchema.optional(), svals5: battleValuesSchema.optional(),
  functvals: z.array(trait).max(200).default([]), funcquestTvals: z.array(trait).max(200).default([]),
  overWriteTvalsList: z.array(z.unknown()).max(100).default([]), funcGroup: z.array(z.unknown()).max(100).default([]),
  script: z.record(z.string(), z.unknown()).default({}),
  buffs: z.array(z.object({ type: z.string(), name: z.string().optional(), tvals: z.array(trait).max(200).default([]), ckSelfIndv: z.array(trait).max(200).default([]), ckOpIndv: z.array(trait).max(200).default([]), script: z.record(z.string(), z.unknown()).default({}) })).max(100).default([]),
});
export const battleSkillSchema = z.object({ id: z.number().int().positive(), name: z.string().max(500), num: z.number().int().default(0), condLimitCount: z.number().int().default(0), coolDown: z.array(z.number().int()).max(20).default([]), functions: z.array(battleFunctionSchema).max(100) });
export type BattleRawFunction = z.infer<typeof battleFunctionSchema>;
export const functionRows = (fn: BattleRawFunction | undefined) => [fn?.svals, fn?.svals2, fn?.svals3, fn?.svals4, fn?.svals5];
const cards: Record<number, FgoBattleCard | "extra"> = { 4001: "arts", 4002: "buster", 4003: "quick", 4004: "extra" };
const kinds: Record<string, keyof FgoBattleBuffs | "regeneration"> = { upAtk: "attack", upCommandall: "card", upNpdamage: "npDamage", upDropnp: "npGain", upDamage: "power", addDamage: "flatDamage", upCriticaldamage: "criticalDamage", upGrantInstantdeath: "deathSuccess", upSelfturnendNp: "regeneration" };

// Do not infer arbitrary script/trait/probability conditions. Unsupported effects remain visible.
export function normalizeBattleEffect(fn: BattleRawFunction, id: string, npTiming?: "before" | "after"): FgoBattleEffect | null {
  const target = ({ self: "self", ptOne: "ally", ptAll: "party" } as const)[fn.funcTargetType as "self"];
  if (!target || fn.funcTargetTeam === "enemy" || fn.functvals.length || fn.funcquestTvals.length || fn.overWriteTvalsList.length || fn.funcGroup.length || Object.keys(fn.script).length) return null;
  const buff = fn.buffs[0];
  const kind = fn.funcType === "gainNp" ? "charge" : ["addState", "addStateShort"].includes(fn.funcType) && fn.buffs.length === 1 ? kinds[buff?.type] : undefined;
  if (!kind) return null;
  let card: FgoBattleEffect["card"];
  if (buff) {
    if (Object.keys(buff.script).some((key) => key !== "ProgressSelfTurn") || buff.ckOpIndv.length) return null;
    const selectors = buff.ckSelfIndv.map((item) => item.id);
    if (selectors.length) { if (selectors.length !== 1 || !cards[selectors[0]]) return null; card = cards[selectors[0]]; }
    if (buff.tvals.some((item) => item.id !== 5000 && item.id !== selectors[0])) return null;
  }
  const rows = npTiming ? functionRows(fn) : [fn.svals];
  const allowed = new Set(["Value", "Rate", "Turn", "Count"]);
  if (rows.some((row) => !row?.length || (npTiming && row.length !== 5) || row.some((item) => item.Value === undefined || (item.Rate ?? 1000) < 1000 || (item.Count ?? -1) !== -1 || (item.Turn !== undefined && (!Number.isInteger(item.Turn) || (item.Turn !== -1 && item.Turn < 1))) || Object.keys(item).some((key) => !allowed.has(key))))) return null;
  const divisor = ["charge", "regeneration"].includes(kind) ? 100 : kind === "flatDamage" ? 1 : 10;
  return { id, label: fn.funcPopupText || buff?.name || fn.funcType, kind, target, ...(card ? { card } : {}), values: rows.map((row) => row!.map((item) => item.Value! / divisor)), turns: rows.map((row) => row!.map((item) => item.Turn ?? -1)), ...(npTiming ? { timing: npTiming } : {}) };
}
export function normalizeBattleSkill(skill: z.infer<typeof battleSkillSchema>, source: FgoBattleSkill["source"]): FgoBattleSkill {
  const effects: FgoBattleEffect[] = [], warnings: string[] = [];
  skill.functions.forEach((fn, index) => {
    const effect = normalizeBattleEffect(fn, `${source}:${skill.id}:${index}`);
    if (effect) effects.push(effect); else warnings.push(`${fn.funcPopupText || fn.funcType} · ${fn.funcType} (${fn.funcTargetType})`);
  });
  return { id: skill.id, name: skill.name, slot: skill.num, source, limitCount: skill.condLimitCount, levels: Math.max(1, ...effects.map((effect) => effect.values[0].length)), cooldown: skill.coolDown, effects, warnings };
}
export function selectedBattleSkills(setup: FgoBattleSetup): FgoBattleSkill[] {
  const all = [...(setup.data.servant.skills ?? []), ...(setup.data.equip?.skills ?? [])];
  return all.filter((skill) => skill.source !== "equip" || skill.limitCount === (setup.ceLimit ?? 0));
}
export function battleEffectValue(effect: FgoBattleEffect, setup: FgoBattleSetup, level = setup.npLevel): number {
  const row = effect.values[effect.timing ? setup.overcharge - 1 : 0];
  const value = row?.[Math.min(level - 1, row.length - 1)];
  if (value === undefined) throw new Error("선택한 효과 레벨의 수치가 없습니다.");
  return value;
}
export function scheduledBattleEffects(setup: FgoBattleSetup, turn: number, activeTurns = [1, 2, 3]) {
  if (!setup.automaticEffects) return [];
  const result: Array<{ effect: FgoBattleEffect; value: number; starts: number; expires: number; source: FgoBattleSkill["source"] }> = [];
  const skills = selectedBattleSkills(setup);
  const uses = setup.skillUses ?? [];
  for (const use of uses) {
    const skill = skills.find((skill) => skill.source === "skill" && skill.id === use.skillId);
    if (!skill || !Number.isInteger(use.level) || use.level < 1 || use.level > skill.levels || use.turn < 1 || use.turn > 3) throw new Error("스킬 버전·레벨·사용 턴을 확인하세요.");
    const previous = uses.filter((other) => skills.find((s) => s.id === other.skillId)?.slot === skill.slot && other.turn < use.turn).sort((a, b) => a.turn - b.turn).at(-1);
    const previousSkill = previous && skills.find((s) => s.id === previous.skillId);
    if (previous && activeTurns.filter((active) => active >= previous.turn && active < use.turn).length < (previousSkill?.cooldown[previous.level - 1] ?? 99)) throw new Error("스킬 재사용 대기시간보다 빠르게 사용했습니다.");
    if (uses.filter((other) => other.turn === use.turn && skills.find((s) => s.id === other.skillId)?.slot === skill.slot).length > 1) throw new Error("같은 턴에 같은 슬롯의 스킬 버전을 중복 사용할 수 없습니다.");
  }
  for (const skill of skills) {
    const activations = skill.source === "skill" ? uses.filter((use) => use.skillId === skill.id) : [{ turn: 1, level: 1 }];
    for (const use of activations) for (const effect of skill.effects) {
      const duration = effect.turns[0][Math.min(use.level - 1, effect.turns[0].length - 1)];
      const expires = duration === -1 ? 99 : use.turn + duration - 1;
      const elapsed = activeTurns.filter((active) => active >= use.turn && active <= turn).length;
      if (effect.kind === "charge" ? use.turn === turn : turn >= use.turn && (duration === -1 || elapsed <= duration)) result.push({ effect, value: battleEffectValue(effect, setup, use.level), starts: use.turn, expires, source: skill.source });
    }
  }
  return result;
}
export function mergeBattleEffects(buffs: FgoBattleBuffs, effects: Array<{ effect: FgoBattleEffect; value: number }>, card: FgoBattleCard | "extra"): FgoBattleBuffs {
  const result = { ...buffs };
  for (const { effect, value } of effects) {
    if (effect.kind === "charge" || effect.kind === "regeneration" || (effect.card && effect.card !== card)) continue;
    result[effect.kind] = (result[effect.kind] ?? 0) + value;
  }
  return result;
}
