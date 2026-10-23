import type { ArknightsCatalog, ArknightsCost, ArknightsOperator } from "./catalog-types";
import { createEmptyOperatorProgress, type ArknightsAccountState, type OperatorProgress } from "./state";

export type MaterialNeed = { itemId: string; required: number; owned: number; missing: number };
export type TrainingPlan = {
  goals: { id: string; operatorId: string; costs: ArknightsCost; experience: number; warnings: string[] }[];
  materials: MaterialNeed[];
  crafting: { itemId: string; quantity: number }[];
  farmNeeds: { itemId: string; quantity: number }[];
  experience: { required: number; owned: number; missing: number };
  warnings: string[];
};

function add(costs: ArknightsCost, extra: ArknightsCost, multiplier = 1) {
  for (const [id, count] of Object.entries(extra)) costs[id] = (costs[id] ?? 0) + count * multiplier;
}

/** Report impossible progress instead of silently pricing a cheaper target. */
export function progressProblems(operator: ArknightsOperator, progress: OperatorProgress): string[] {
  const problems: string[] = [];
  const phase = operator.phases[progress.elite];
  if (!phase || progress.level < 1 || progress.level > phase.maxLevel) problems.push("정예 단계와 레벨을 확인하세요.");
  if (progress.skillLevel < 1 || progress.skillLevel > operator.skillCosts.length + 1 || (progress.elite === 0 && progress.skillLevel > 4)) problems.push("현재 정예 단계에서 가능한 스킬 레벨을 확인하세요.");
  if (progress.potential < 1 || progress.potential > 6) problems.push("잠재능력은 1~6 사이로 입력하세요.");
  for (const [id, rank] of Object.entries(progress.masteries)) {
    const skill = operator.skills.find((item) => item.id === id);
    if (rank > 0 && (!skill || rank > skill.masteryCosts.length || progress.elite < 2 || progress.skillLevel < 7)) problems.push("특화는 2정예·스킬 7레벨과 해당 스킬이 필요합니다.");
  }
  for (const [id, rank] of Object.entries(progress.modules)) {
    const equipment = operator.modules.find((item) => item.id === id);
    if (rank > 0 && (!equipment || rank > equipment.costs.length || progress.elite < 2 || progress.level < equipment.unlockLevel)) problems.push("모듈 해금에 필요한 정예·레벨을 확인하세요.");
  }
  return [...new Set(problems)];
}

export function calculateTrainingPlan(catalog: ArknightsCatalog, state: ArknightsAccountState): TrainingPlan {
  const operators = new Map(catalog.operators.map((operator) => [operator.id, operator]));
  const items = new Map(catalog.items.map((item) => [item.id, item]));
  const total: ArknightsCost = {};
  let experience = 0;
  // Multiple goals for an operator are sequential milestones, never double-charge earlier ones.
  const progress = structuredClone(state.roster);
  const goals = [...state.goals].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)).map((goal) => {
    const operator = operators.get(goal.operatorId);
    const costs: ArknightsCost = {};
    let goalExperience = 0;
    const current = progress[goal.operatorId] ?? createEmptyOperatorProgress();
    const target = goal.target;
    const warnings = !operator ? ["현재 데이터에 없는 오퍼레이터입니다."] : [...progressProblems(operator, current), ...progressProblems(operator, target)];
    if (operator && warnings.length === 0) {
      for (let elite = current.elite; elite <= target.elite; elite += 1) {
        const start = elite === current.elite ? current.level : 1;
        const end = elite === target.elite ? target.level : operator.phases[elite].maxLevel;
        for (let level = start; level < end; level += 1) {
          const exp = catalog.level.experience[elite]?.[level - 1];
          const lmd = catalog.level.lmd[elite]?.[level - 1];
          if (exp === undefined || lmd === undefined) { warnings.push("레벨업 비용 데이터가 부족합니다."); break; }
          goalExperience += exp;
          costs["4001"] = (costs["4001"] ?? 0) + lmd;
        }
        if (elite > current.elite) add(costs, operator.phases[elite].promotionCost);
      }
      for (let rank = current.skillLevel; rank < target.skillLevel; rank += 1) add(costs, operator.skillCosts[rank - 1]);
      for (const skill of operator.skills) {
        for (let rank = current.masteries[skill.id] ?? 0; rank < (target.masteries[skill.id] ?? 0); rank += 1) add(costs, skill.masteryCosts[rank]);
      }
      for (const equipment of operator.modules) {
        for (let rank = current.modules[equipment.id] ?? 0; rank < (target.modules[equipment.id] ?? 0); rank += 1) add(costs, equipment.costs[rank]);
      }
      if (warnings.length === 0) {
        add(total, costs);
        experience += goalExperience;
        progress[goal.operatorId] = mergeProgress(current, target);
      }
    }
    return { id: goal.id, operatorId: goal.operatorId, costs: warnings.length ? {} : costs, experience: warnings.length ? 0 : goalExperience, warnings };
  });
  const materials = Object.entries(total).filter(([, count]) => count > 0).map(([itemId, required]) => ({ itemId, required, owned: state.inventory[itemId] ?? 0, missing: Math.max(0, required - (state.inventory[itemId] ?? 0)) }));
  const stock = { ...state.inventory };
  const raw: ArknightsCost = {};
  const crafting: ArknightsCost = {};
  const warnings = goals.flatMap((goal) => goal.warnings.map((warning) => `${operators.get(goal.operatorId)?.name ?? goal.operatorId}: ${warning}`));
  function satisfy(itemId: string, amount: number, path: Set<string>) {
    const used = Math.min(stock[itemId] ?? 0, amount);
    stock[itemId] = (stock[itemId] ?? 0) - used;
    const needed = amount - used;
    if (needed <= 0) return;
    const item = items.get(itemId);
    if (!item?.recipe || !Object.keys(item.recipe).length || path.has(itemId)) {
      raw[itemId] = (raw[itemId] ?? 0) + needed;
      if (path.has(itemId)) warnings.push(`${item?.name ?? itemId}: 순환 합성식은 계산에서 제외했습니다.`);
      return;
    }
    crafting[itemId] = (crafting[itemId] ?? 0) + needed;
    const visited = new Set([...path, itemId]);
    for (const [ingredient, quantity] of Object.entries(item.recipe)) satisfy(ingredient, quantity * needed, visited);
    if (item.recipeLmd) satisfy("4001", item.recipeLmd * needed, visited);
  }
  // High-grade direct needs claim owned items before recipes use the same stock.
  const remaining: ArknightsCost = {};
  for (const [id, amount] of Object.entries(total)) {
    const used = Math.min(stock[id] ?? 0, amount);
    stock[id] = (stock[id] ?? 0) - used;
    remaining[id] = amount - used;
  }
  for (const [id, amount] of Object.entries(remaining)) satisfy(id, amount, new Set());
  const ownedExperience = catalog.items.reduce((sum, item) => sum + (item.experience ?? 0) * (state.inventory[item.id] ?? 0), 0);
  return { goals, materials, crafting: Object.entries(crafting).map(([itemId, quantity]) => ({ itemId, quantity })), farmNeeds: Object.entries(raw).filter(([, quantity]) => quantity > 0).map(([itemId, quantity]) => ({ itemId, quantity })), experience: { required: experience, owned: ownedExperience, missing: Math.max(0, experience - ownedExperience) }, warnings: [...new Set(warnings)] };
}

export function mergeProgress(current: OperatorProgress, target: OperatorProgress): OperatorProgress {
  const merge = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((id) => [id, Math.max(a[id] ?? 0, b[id] ?? 0)]));
  return { elite: Math.max(current.elite, target.elite), level: current.elite > target.elite ? current.level : current.elite < target.elite ? target.level : Math.max(current.level, target.level), skillLevel: Math.max(current.skillLevel, target.skillLevel), potential: Math.max(current.potential, target.potential), masteries: merge(current.masteries, target.masteries), modules: merge(current.modules, target.modules) };
}

export type FarmRecommendation = { itemId: string; quantity: number; stageId: string; code: string; apCost: number; dropRate: number; expectedRuns: number; expectedSanity: number; samples: number; isEvent: boolean; available: boolean; endAt: number | null };
export function recommendFarming(catalog: ArknightsCatalog, needs: { itemId: string; quantity: number }[], strategy: "now" | "wait", now = Date.now()): FarmRecommendation[] {
  return needs.flatMap(({ itemId, quantity }) => {
    const options = catalog.farming.stages.flatMap((stage): FarmRecommendation[] => {
      if (stage.apCost <= 0) return [];
      const start = stage.startAt ? Date.parse(stage.startAt) : null;
      const end = stage.endAt ? Date.parse(stage.endAt) : null;
      if (stage.availability === "scheduled" && (start === null || end === null || !Number.isFinite(start) || !Number.isFinite(end))) return [];
      if (end !== null && end <= now) return [];
      const available = start === null || start <= now;
      if (!available && strategy === "now") return [];
      // Observation intervals describe sample collection, not when a stage can be played.
      const drop = stage.drops.filter((drop) => drop.itemId === itemId && drop.times >= 100 && drop.quantity > 0 && drop.start <= now).sort((a, b) => b.start - a.start || b.times - a.times)[0];
      if (!drop) return [];
      const rate = drop.quantity / drop.times;
      const expectedRuns = quantity / rate;
      return [{ itemId, quantity, stageId: stage.id, code: stage.code, apCost: stage.apCost, dropRate: rate, expectedRuns, expectedSanity: expectedRuns * stage.apCost, samples: drop.times, isEvent: stage.availability === "scheduled", available, endAt: end }];
    });
    options.sort((a, b) => a.expectedSanity - b.expectedSanity || b.samples - a.samples || a.code.localeCompare(b.code));
    return options.slice(0, 1);
  });
}

export function getRecruitmentResults(catalog: ArknightsCatalog, selected: string[], roster: ArknightsAccountState["roster"], hours = 9) {
  const tags = [...new Set(selected)].filter((id) => catalog.recruitmentTags.some((tag) => tag.id === id)).slice(0, 5);
  if (!tags.length) return [];
  const topTag = catalog.recruitmentTags.find((tag) => /고급특별채용|고급 특별 채용|Top Operator/.test(tag.name))?.id;
  const combinations: string[][] = [];
  for (let mask = 1; mask < 2 ** tags.length; mask += 1) {
    const combination = tags.filter((_, index) => mask & (1 << index));
    if (combination.length <= 3) combinations.push(combination);
  }
  return combinations.map((combination) => {
    const operators = catalog.operators.filter((operator) => operator.recruitable && combination.every((tag) => operator.tags.includes(tag)) && (operator.rarity !== 6 || (hours === 9 && !!topTag && combination.includes(topTag))) && (hours < 9 || operator.rarity >= 3) && (hours >= 4 || operator.rarity <= 4));
    return { tags: combination, operators, guaranteedRarity: operators.length ? Math.min(...operators.map((operator) => operator.rarity)) : 0, unownedCount: operators.filter((operator) => !roster[operator.id]).length };
  }).filter((result) => result.operators.length).sort((a, b) => b.guaranteedRarity - a.guaranteedRarity || b.unownedCount - a.unownedCount || a.operators.length - b.operators.length || a.tags.length - b.tags.length);
}

export function koreaToday(now = new Date()) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now); }

export function forecastBudget(state: ArknightsAccountState, today = koreaToday()) {
  let orundum = state.budget.orundum;
  let tickets = state.budget.tickets;
  let primes = state.budget.originium;
  let previousDay = 0;
  const plans = [...state.plans].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map((plan) => {
    const daysUntil = Math.max(0, Math.round((Date.parse(`${plan.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000));
    const incomeOrundum = (daysUntil - previousDay) * (state.budget.dailyOrundum + (state.budget.monthlyCard ? 200 : 0)) + (Math.floor(daysUntil / 7) - Math.floor(previousDay / 7)) * state.budget.weeklyOrundum;
    orundum += incomeOrundum;
    previousDay = daysUntil;
    const availablePulls = Math.max(0, Math.floor(orundum / 600) + tickets);
    const spentTickets = Math.min(tickets, plan.pulls);
    tickets -= spentTickets;
    orundum -= (plan.pulls - spentTickets) * 600;
    primes -= plan.primeCost;
    return { planId: plan.id, daysUntil, incomeOrundum, availablePulls, remainingOrundum: orundum, remainingTickets: tickets, remainingOriginium: primes, shortfallPulls: Math.max(0, Math.ceil(-orundum / 600)), shortfallOriginium: Math.max(0, -primes) };
  });
  return { plans, totalPlannedPulls: state.plans.reduce((sum, plan) => sum + plan.pulls, 0), totalPrimeCost: state.plans.reduce((sum, plan) => sum + plan.primeCost, 0) };
}
