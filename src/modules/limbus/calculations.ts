import type { LimbusCatalog } from "@/modules/limbus/types";
import type { LimbusGoal, LimbusWorkspace } from "@/modules/limbus/workspace";

export type LimbusGoalCost = {
  goalId: string; name: string; sinnerId: number; owned: boolean;
  currentLevel: number; targetLevel: number; currentStage: number; targetStage: number;
  xp: number; thread: number; shards: number; spinchains: number; dispenseShards: number;
  error?: string;
};

export function calculateGoalCost(catalog: LimbusCatalog, state: LimbusWorkspace, goal: LimbusGoal, options: { includeDispense?: boolean } = {}): LimbusGoalCost {
  const identity = goal.kind === "identity" ? catalog.identities.find((entry) => entry.id === goal.targetId) : undefined;
  const ego = goal.kind === "ego" ? catalog.egos.find((entry) => entry.id === goal.targetId) : undefined;
  const entry = identity ?? ego;
  const ownedIdentity = identity ? state.ownedIdentities[identity.id] : undefined;
  const ownedEgo = ego ? state.ownedEgos[ego.id] : undefined;
  const currentLevel = ownedIdentity?.level ?? 1;
  const currentStage = ownedIdentity?.uptie ?? ownedEgo?.threadspin ?? 1;
  const result: LimbusGoalCost = { goalId: goal.id, name: entry?.name ?? goal.targetId, sinnerId: entry?.sinnerId ?? 0, owned: Boolean(ownedIdentity || ownedEgo), currentLevel, targetLevel: identity ? goal.level : 1, currentStage, targetStage: goal.uptie, xp: 0, thread: 0, shards: 0, spinchains: 0, dispenseShards: 0 };
  const fail = (error: string) => ({ ...result, error });
  if (!entry) return fail("원본 자료에 없는 목표입니다. 다른 대상을 선택하세요.");
  const stageCap = identity ? identity.maxUptie ?? 4 : ego!.maxThreadspin ?? 4;
  if (!Number.isInteger(goal.uptie) || goal.uptie < 1 || goal.uptie > stageCap) return fail(`목표 단계는 1~${stageCap} 범위여야 합니다.`);
  if (identity && (!Number.isInteger(goal.level) || goal.level < 1 || goal.level > catalog.growth.levelCap)) return fail(`목표 레벨은 1~${catalog.growth.levelCap} 범위여야 합니다.`);
  if (identity && goal.level > currentLevel) {
    const start = catalog.growth.xp.find((row) => row.level === currentLevel);
    const target = catalog.growth.xp.find((row) => row.level === goal.level);
    if (!start || !target || target.cumulative < start.cumulative) return fail("해당 레벨의 경험치 자료가 없어 계산할 수 없습니다.");
    result.xp = target.cumulative - start.cumulative;
  }
  const costs = catalog.growth.uptie[identity ? "0".repeat(identity.rarity) : ego!.rank];
  if (!costs && (goal.uptie > currentStage || (!result.owned && options.includeDispense))) return fail("해당 등급의 육성 비용 자료가 없습니다.");
  if (!result.owned && options.includeDispense) {
    if (!costs?.[0]) return fail("정가 비용 자료가 없습니다.");
    result.dispenseShards = costs[0].shard;
    result.shards += costs[0].shard;
    result.thread += costs[0].thread;
    result.spinchains += costs[0].spinchain;
  }
  for (let stage = currentStage; stage < goal.uptie; stage += 1) {
    const cost = costs?.[stage];
    if (!cost) return fail(`${stage}→${stage + 1}단계 비용 자료가 없습니다.`);
    result.thread += cost.thread;
    result.shards += cost.shard;
    result.spinchains += cost.spinchain;
  }
  return result;
}

export function calculateGrowthPlan(catalog: LimbusCatalog, state: LimbusWorkspace, options: { includeDispense?: boolean; crateAllocation?: Record<string, number> } = {}) {
  // Repeated goals for the same item represent one upgrade, never two purchases.
  const targets = new Map<string, LimbusGoal>();
  for (const goal of state.goals) {
    const key = `${goal.kind}:${goal.targetId}`;
    const existing = targets.get(key);
    targets.set(key, existing ? { ...existing, level: Math.max(existing.level, goal.level), uptie: Math.max(existing.uptie, goal.uptie) } : goal);
  }
  const costs = [...targets.values()].map((goal) => calculateGoalCost(catalog, state, goal, options));
  const errors = costs.flatMap((cost) => cost.error ? [`${cost.name}: ${cost.error}`] : []);
  const total = { xp: 0, thread: 0, shards: 0, spinchains: 0 };
  const bySinner: Record<string, { required: number; owned: number; missing: number; allocatedCrates: number; estimatedCrateShards: number; remaining: number }> = {};
  for (const cost of costs) {
    if (cost.error) continue;
    total.xp += cost.xp; total.thread += cost.thread; total.shards += cost.shards; total.spinchains += cost.spinchains;
    const key = String(cost.sinnerId);
    bySinner[key] ??= { required: 0, owned: state.resources.shards[key] ?? 0, missing: 0, allocatedCrates: 0, estimatedCrateShards: 0, remaining: 0 };
    bySinner[key].required += cost.shards;
  }
  let allocatedCrates = 0;
  for (const [key, count] of Object.entries(options.crateAllocation ?? {})) {
    if (!Number.isInteger(count) || count < 0 || !bySinner[key]) { errors.push("상자 배분은 목표 수감자에게 0 이상의 정수로 입력하세요."); continue; }
    allocatedCrates += count;
  }
  const validAllocation = allocatedCrates <= state.resources.crates;
  if (!validAllocation) errors.push("배분한 상자가 보유 상자보다 많습니다.");
  for (const [key, row] of Object.entries(bySinner)) {
    row.missing = Math.max(0, row.required - row.owned);
    const allocation = options.crateAllocation?.[key] ?? 0;
    row.allocatedCrates = validAllocation && Number.isInteger(allocation) && allocation >= 0 ? allocation : 0;
    row.estimatedCrateShards = row.allocatedCrates * 2;
    row.remaining = Math.max(0, row.missing - row.estimatedCrateShards);
  }
  return { costs, errors, total, bySinner, allocatedCrates: validAllocation ? allocatedCrates : 0, missing: { xp: Math.max(0, total.xp - state.resources.exp), thread: Math.max(0, total.thread - state.resources.thread), spinchains: Math.max(0, total.spinchains - state.resources.spinchains) } };
}

export function addSelectedDeckGoals(catalog: LimbusCatalog, state: LimbusWorkspace): LimbusWorkspace {
  const deck = state.decks.find((entry) => entry.id === state.selectedDeckId);
  if (!deck) return state;
  const goals = state.goals.map((goal) => ({ ...goal }));
  const add = (kind: LimbusGoal["kind"], targetId: string, level: number, uptie: number) => {
    const existing = goals.find((goal) => goal.kind === kind && goal.targetId === targetId);
    if (existing) { existing.level = Math.max(existing.level, level); existing.uptie = Math.max(existing.uptie, uptie); return; }
    if (goals.length < 100) {
      const prefix = `deck-goal-${kind}-${targetId.slice(0, 100)}`;
      let id = prefix;
      for (let suffix = 1; goals.some((goal) => goal.id === id); suffix += 1) id = `${prefix}-${suffix}`;
      goals.push({ id, kind, targetId, level, uptie });
    }
  };
  for (const member of deck.members) {
    const identity = catalog.identities.find((entry) => entry.id === member.identityId);
    if (identity) add("identity", identity.id, catalog.growth.levelCap, Math.min(identity.maxUptie ?? 4, Math.max(4, state.ownedIdentities[identity.id]?.uptie ?? 1)));
    for (const id of member.egoIds) {
      const ego = catalog.egos.find((entry) => entry.id === id);
      if (ego) add("ego", ego.id, 1, Math.min(ego.maxThreadspin ?? 4, Math.max(4, state.ownedEgos[id]?.threadspin ?? 1)));
    }
  }
  return { ...state, goals };
}

export function estimateLuxRuns(required: number, reward: number, modulesPerRun: number) {
  if (![required, reward, modulesPerRun].every(Number.isFinite) || required < 0 || reward <= 0 || modulesPerRun <= 0) return null;
  const runs = Math.ceil(required / reward);
  return { runs, modules: runs * modulesPerRun };
}

export type LimbusClashSide = { basePower: number; coinPower: number; coins: number; sanity: number; modifier?: number };

function powerDistribution(side: LimbusClashSide, coins: number) {
  const heads = 0.5 + side.sanity / 100;
  let probabilities = [1];
  for (let coin = 0; coin < coins; coin += 1) {
    const next = Array<number>(probabilities.length + 1).fill(0);
    for (let count = 0; count < probabilities.length; count += 1) { next[count] += probabilities[count] * (1 - heads); next[count + 1] += probabilities[count] * heads; }
    probabilities = next;
  }
  return probabilities.map((chance, count) => ({ power: Math.max(0, side.basePower + (side.modifier ?? 0) + count * side.coinPower), chance }));
}

export function calculateClashProbability(left: LimbusClashSide, right: LimbusClashSide) {
  for (const side of [left, right]) {
    if (![side.basePower, side.coinPower, side.coins, side.sanity, side.modifier ?? 0].every(Number.isInteger) || side.coins < 1 || side.coins > 7 || Math.abs(side.sanity) > 45 || Math.abs(side.basePower) > 1_000 || Math.abs(side.coinPower) > 100 || Math.abs(side.modifier ?? 0) > 100) throw new RangeError("코인은 1~7개, 정신력은 -45~45, 위력은 허용 범위의 정수여야 합니다.");
  }
  const rounds = new Map<string, { win: number; lose: number; tie: number }>();
  for (let a = 1; a <= left.coins; a += 1) for (let b = 1; b <= right.coins; b += 1) {
    const outcome = { win: 0, lose: 0, tie: 0 };
    for (const one of powerDistribution(left, a)) for (const two of powerDistribution(right, b)) outcome[one.power > two.power ? "win" : one.power < two.power ? "lose" : "tie"] += one.chance * two.chance;
    rounds.set(`${a}:${b}`, outcome);
  }
  let states = new Map([[`${left.coins}:${right.coins}`, 1]]);
  let win = 0; let lose = 0;
  for (let round = 0; round < 99; round += 1) {
    const next = new Map<string, number>();
    const add = (key: string, chance: number) => next.set(key, (next.get(key) ?? 0) + chance);
    for (const [key, chance] of states) {
      const [a, b] = key.split(":").map(Number);
      const outcome = rounds.get(key)!;
      if (b === 1) win += chance * outcome.win; else add(`${a}:${b - 1}`, chance * outcome.win);
      if (a === 1) lose += chance * outcome.lose; else add(`${a - 1}:${b}`, chance * outcome.lose);
      add(key, chance * outcome.tie);
    }
    states = next;
  }
  return { win, lose, void: Math.max(0, [...states.values()].reduce((sum, chance) => sum + chance, 0)) };
}

export function calculateExtractionChance(probabilityPercent: number, draws: number) {
  if (!Number.isFinite(probabilityPercent) || probabilityPercent < 0 || probabilityPercent > 100 || !Number.isInteger(draws) || draws < 0 || draws > 1_000_000) throw new RangeError("확률은 0~100%, 추출 수는 0~1,000,000의 정수로 입력하세요.");
  const p = probabilityPercent / 100;
  const finiteOrNull = (value: number) => Number.isFinite(value) ? value : null;
  const threshold = (chance: number) => p === 0 ? null : p === 1 ? 1 : finiteOrNull(Math.ceil(Math.log1p(-chance) / Math.log1p(-p)));
  return { atLeastOne: p === 1 ? Number(draws > 0) : -Math.expm1(draws * Math.log1p(-p)), expectedDraws: p === 0 ? null : finiteOrNull(1 / p), draws90: threshold(0.9), draws95: threshold(0.95) };
}
