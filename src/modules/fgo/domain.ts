import type { FgoAccountData, FgoCost, FgoDetail, FgoFarmData, FgoMaterialNeed, FgoPlan } from "./types";
import { calculateFgoEquipTraining, calculateFgoServantTraining, FGO_GRAIL_ITEM } from "./training";
import type { FgoTrainingRow } from "./training-types";

/** Atlas cost keys describe the starting level: ascension 0→1 uses key 0. */
export function calculateFgoPlan(data: FgoAccountData, details: FgoDetail[]): FgoPlan {
  const byId = new Map(details.filter((detail) => detail.kind === "servant").map((detail) => [detail.id, detail]));
  const materials = new Map<number, FgoMaterialNeed>();
  const incompleteIds = new Set<number>();
  const training: FgoTrainingRow[] = [];
  let qp = 0;
  let estimatedQp = 0;
  const addCost = (cost: FgoCost | undefined, id: number) => {
    if (!cost) { incompleteIds.add(id); return; }
    qp += cost.qp;
    for (const { item, amount } of cost.items) {
      const need = materials.get(item.id) ?? { item, required: 0, owned: data.inventory[String(item.id)] ?? 0, missing: 0 };
      need.required += amount;
      materials.set(item.id, need);
    }
  };
  const addLevels = (from: number, to: number, costs: Record<string, FgoCost>, id: number, min = 1, max = 10) => {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < min || to > max || to < from) { incompleteIds.add(id); return; }
    for (let level = from; level < to; level++) addCost(costs[String(level)], id);
  };
  for (const servant of data.servants) {
    const detail = byId.get(servant.id);
    if (servant.targetLevel !== undefined) {
      const result = calculateFgoServantTraining(servant, detail);
      training.push(result);
      if (result.error) incompleteIds.add(servant.id);
      else {
        addCost({ qp: (result.levelingQp ?? 0) + (result.grailQp ?? 0), items: [
          ...(result.grails ? [{ item: FGO_GRAIL_ITEM, amount: result.grails }] : []),
          ...(result.coins && detail?.coin ? [{ item: detail.coin, amount: result.coins }] : []),
        ] }, servant.id);
      }
    }
    if (!detail) { incompleteIds.add(servant.id); continue; }
    addLevels(servant.current.ascension, servant.target.ascension, detail.ascensionMaterials, servant.id, 0, 4);
    for (let slot = 0; slot < 3; slot++) {
      addLevels(servant.current.skills[slot], servant.target.skills[slot], detail.skillMaterials, servant.id);
    }
    for (let slot = 0; slot < 5; slot++) {
      const from = servant.current.appendSkills[slot];
      const to = servant.target.appendSkills[slot];
      if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > 10 || to < from) { incompleteIds.add(servant.id); continue; }
      if (from === 0 && to > 0) addCost(detail.appendUnlockMaterials?.[String(slot)], servant.id);
      addLevels(Math.max(1, from), Math.max(1, to), detail.appendSkillMaterials, servant.id);
    }
  }
  const equipsById = new Map(details.filter((detail) => detail.kind === "equip").map((detail) => [detail.id, detail]));
  for (const equip of data.equips) {
    if (equip.targetLevel === undefined) continue;
    const result = calculateFgoEquipTraining(equip, equipsById.get(equip.id));
    if (result.levelingQp !== null && !Number.isSafeInteger(estimatedQp + result.levelingQp)) {
      result.error = "예장 QP 추정 합계가 정확히 계산할 수 있는 범위를 넘었어요.";
      result.levelingQp = null;
    }
    training.push(result);
    if (result.error || result.levelingQp === null) incompleteIds.add(equip.id);
    else { estimatedQp += result.levelingQp; }
  }
  return {
    materials: [...materials.values()].map((need) => ({ ...need, missing: Math.max(0, need.required - need.owned) })).sort((a, b) => b.missing - a.missing || a.item.id - b.item.id),
    qp, ownedQp: data.qp, missingQp: Math.max(0, qp - data.qp), incompleteIds: [...incompleteIds],
    training, estimatedQp,
  };
}

/** Rates are expected items per run, so multi-drop nodes may legitimately exceed 1. */
export function recommendFgoQuests(need: FgoMaterialNeed, farm: FgoFarmData) {
  if (!Number.isFinite(need.missing) || need.missing <= 0) return [];
  return farm.quests.flatMap((quest) => {
    const rate = quest.drops[String(need.item.id)];
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100 || !Number.isFinite(quest.ap) || quest.ap <= 0 || !Number.isInteger(quest.runs) || quest.runs <= 0) return [];
    const expectedRuns = Math.ceil(need.missing / rate);
    return [{ quest, rate, expectedRuns, expectedAp: expectedRuns * quest.ap }];
  }).sort((a, b) => a.quest.ap / a.rate - b.quest.ap / b.rate || b.quest.runs - a.quest.runs || a.quest.id - b.quest.id).slice(0, 5);
}
