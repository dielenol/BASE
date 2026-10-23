import type { LimbusSkill } from "./types";

export const LIMBUS_CLASH_LIMITS = {
  coins: 12,
  rounds: 99,
  paralysis: 999,
  power: 1_000,
  coinPower: 100,
  modifier: 100,
  offenseLevel: 999,
  processedStates: 40_000,
  operations: 2_000_000,
} as const;

export type LimbusClashCoin = {
  /** Signed heads contribution, before the side-wide coin modifier. */
  power: number;
  kind?: "normal" | "unbreakable";
  /** Attack-phase reuse is recorded, but does not add coins to a clash. */
  attackReuses?: number;
};

export type PreciseClashSide = {
  basePower: number;
  coins: readonly LimbusClashCoin[];
  sanity: number;
  /** Overrides SP for this calculation, including forced-head/tail effects. */
  headsChance?: number;
  /** Optional first-exchange override for effects limited to the opening clash. */
  openingHeadsChance?: number;
  paralysis?: number;
  offenseLevel?: number;
  baseModifier?: number;
  coinModifier?: number;
  finalModifier?: number;
  clashModifier?: number;
};

/** Public implementations disagree on these details; the caller chooses explicitly. */
export type LimbusClashRules = {
  lossOrder: "first" | "last";
  crackedCoins: "attack-only" | "reroll-at-one";
};

export const DEFAULT_LIMBUS_CLASH_RULES: LimbusClashRules = {
  lossOrder: "first",
  crackedCoins: "attack-only",
};

type Exchange = { win: number; lose: number; tie: number };
export type PreciseClashResult = {
  win: number;
  lose: number;
  /** Probability still clashing after the game's 99-exchange limit. */
  void: number;
  /** Unprocessed mass at an explicit calculation/resource limit, never assigned a winner. */
  unresolved: number;
  opening: Exchange & { leftRange: [number, number]; rightRange: [number, number] };
  leftWinsByRemaining: number[];
  rightWinsByRemaining: number[];
  offenseBonus: { left: number; right: number };
  rounds: number;
  processedStates: number;
  operations: number;
  stoppedBy: "complete" | "round-limit" | "resource-limit";
  probabilityMass: number;
};

type Options = {
  rules?: LimbusClashRules;
  /** A smaller test/exploration cap produces unresolved mass, not a game cancellation. */
  maxRounds?: number;
  maxStates?: number;
  maxOperations?: number;
};
type State = { leftLost: number; rightLost: number; leftParalysis: number; rightParalysis: number; chance: number };
type PowerChance = { power: number; chance: number };
type RollingCoin = { power: number };
type SideSnapshot = PreciseClashSide & { paralysis: number; headsChance: number };

function integer(value: number, min: number, max: number, name: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError(`${name}: ${min}~${max} 범위의 정수가 필요합니다.`);
}

function probability(value: number, name: string) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name}: 0~1 범위의 확률이 필요합니다.`);
}

function snapshot(side: PreciseClashSide): SideSnapshot {
  const limits = LIMBUS_CLASH_LIMITS;
  integer(side.basePower, -limits.power, limits.power, "기본 위력");
  integer(side.sanity, -45, 45, "정신력");
  integer(side.paralysis ?? 0, 0, limits.paralysis, "마비");
  if (side.offenseLevel !== undefined) integer(side.offenseLevel, 0, limits.offenseLevel, "공격 레벨");
  for (const value of [side.baseModifier, side.coinModifier, side.finalModifier, side.clashModifier]) integer(value ?? 0, -limits.modifier, limits.modifier, "위력 보정");
  if (side.headsChance !== undefined) probability(side.headsChance, "앞면 확률");
  if (side.openingHeadsChance !== undefined) probability(side.openingHeadsChance, "첫 합 앞면 확률");
  if (!Array.isArray(side.coins) || side.coins.length < 1 || side.coins.length > limits.coins) throw new RangeError(`코인은 1~${limits.coins}개가 필요합니다.`);
  for (const coin of side.coins) {
    integer(coin.power, -limits.coinPower, limits.coinPower, "코인 위력");
    integer(coin.attackReuses ?? 0, 0, 10, "공격 단계 재사용");
    if (coin.kind !== undefined && coin.kind !== "normal" && coin.kind !== "unbreakable") throw new RangeError("지원하지 않는 코인 종류입니다.");
  }
  return { ...side, coins: side.coins.map(coin => ({ ...coin })), paralysis: side.paralysis ?? 0, headsChance: side.headsChance ?? (50 + side.sanity) / 100 };
}

/** Only the higher side gains a bonus: differences 1,2 -> 0; 3,4,5 -> 1. */
export function clashOffenseBonus(left?: number, right?: number) {
  for (const value of [left, right]) if (value !== undefined) integer(value, 0, LIMBUS_CLASH_LIMITS.offenseLevel, "공격 레벨");
  if (left === undefined || right === undefined) return { left: 0, right: 0 };
  return { left: Math.floor(Math.max(0, left - right) / 3), right: Math.floor(Math.max(0, right - left) / 3) };
}

function rollingCoins(side: SideSnapshot, lost: number, rules: LimbusClashRules): RollingCoin[] {
  return side.coins.flatMap((coin, index) => {
    const active = rules.lossOrder === "first" ? index >= lost : index < side.coins.length - lost;
    if (active) return [{ power: coin.power + (side.coinModifier ?? 0) }];
    if (coin.kind !== "unbreakable" || rules.crackedCoins === "attack-only") return [];
    // The comparison model fixes the signed coin power before additive modifiers.
    return [{ power: (coin.power < 0 ? -1 : coin.power > 0 ? 1 : 0) + (side.coinModifier ?? 0) }];
  });
}

function addMass<K>(map: Map<K, number>, key: K, chance: number) {
  if (chance > 0) map.set(key, (map.get(key) ?? 0) + chance);
}

function distribution(side: SideSnapshot, coins: readonly RollingCoin[], paralysis: number, headChance: number, offenseBonus: number) {
  // Integer convolution merges equal powers; no enumeration of all coin-flip paths.
  let sums = new Map<number, number>([[side.basePower + (side.baseModifier ?? 0), 1]]);
  let operations = 0;
  for (let index = Math.min(paralysis, coins.length); index < coins.length; index += 1) {
    const power = coins[index].power;
    if (power === 0) continue;
    const next = new Map<number, number>();
    for (const [sum, chance] of sums) {
      operations += 2;
      addMass(next, sum, chance * (1 - headChance));
      addMass(next, sum + power, chance * headChance);
    }
    sums = next;
  }
  const final = new Map<number, number>();
  for (const [sum, chance] of sums) {
    operations += 1;
    const finalPower = Math.max(0, Math.max(0, sum) + (side.finalModifier ?? 0));
    const clashPower = Math.max(0, finalPower + (side.clashModifier ?? 0) + offenseBonus);
    addMass(final, clashPower, chance);
  }
  return { values: [...final].map(([power, chance]) => ({ power, chance })).sort((a, b) => a.power - b.power), operations };
}

function exchange(left: readonly PowerChance[], right: readonly PowerChance[]): Exchange {
  // A sorted cumulative distribution avoids a quadratic cross-product of powers.
  let win = 0, lose = 0, tie = 0, lower = 0, index = 0;
  const rightMass = right.reduce((sum, item) => sum + item.chance, 0);
  for (const item of left) {
    while (index < right.length && right[index].power < item.power) lower += right[index++].chance;
    const equal = index < right.length && right[index].power === item.power ? right[index].chance : 0;
    win += item.chance * lower;
    tie += item.chance * equal;
    lose += item.chance * Math.max(0, rightMass - lower - equal);
  }
  return { win, lose, tie };
}

function stateKey(state: Omit<State, "chance">) {
  return `${state.leftLost}:${state.rightLost}:${state.leftParalysis}:${state.rightParalysis}`;
}

/**
 * Finite-horizon probability propagation over lost coins and remaining paralysis.
 * Ties consume flips/paralysis and a round, but do not destroy/crack either coin.
 * All mass is retained as a win, loss, 99-round cancellation, or explicit unresolved mass.
 */
export function calculatePreciseClash(leftInput: PreciseClashSide, rightInput: PreciseClashSide, options: Options = {}): PreciseClashResult {
  const left = snapshot(leftInput), right = snapshot(rightInput);
  const rules = options.rules ?? DEFAULT_LIMBUS_CLASH_RULES;
  if (!["first", "last"].includes(rules.lossOrder) || !["attack-only", "reroll-at-one"].includes(rules.crackedCoins)) throw new RangeError("지원하지 않는 합 규칙입니다.");
  const maxRounds = options.maxRounds ?? LIMBUS_CLASH_LIMITS.rounds;
  const maxStates = options.maxStates ?? LIMBUS_CLASH_LIMITS.processedStates;
  const maxOperations = options.maxOperations ?? LIMBUS_CLASH_LIMITS.operations;
  integer(maxRounds, 1, LIMBUS_CLASH_LIMITS.rounds, "라운드 제한");
  integer(maxStates, 1, LIMBUS_CLASH_LIMITS.processedStates, "상태 제한");
  integer(maxOperations, 1, LIMBUS_CLASH_LIMITS.operations, "연산 제한");
  const bonus = clashOffenseBonus(left.offenseLevel, right.offenseLevel);
  const leftRolling = Array.from({ length: left.coins.length }, (_, lost) => rollingCoins(left, lost, rules));
  const rightRolling = Array.from({ length: right.coins.length }, (_, lost) => rollingCoins(right, lost, rules));
  const distributions = new Map<string, PowerChance[]>();
  const exchanges = new Map<string, Exchange>();
  let operations = 0;
  function powers(side: SideSnapshot, rolling: RollingCoin[][], lost: number, paralysis: number, offenseBonus: number, isLeft: boolean, opening: boolean) {
    const headChance = opening ? side.openingHeadsChance ?? side.headsChance : side.headsChance;
    const suppressed = Math.min(paralysis, rolling[lost].length);
    const key = `${isLeft ? "l" : "r"}:${lost}:${suppressed}:${headChance}`;
    let value = distributions.get(key);
    if (!value) {
      const computed = distribution(side, rolling[lost], suppressed, headChance, offenseBonus);
      value = computed.values;
      // Finish at most one bounded pair of distributions before checking the budget.
      operations += computed.operations;
      distributions.set(key, value);
    }
    return value;
  }
  const initialLeft = powers(left, leftRolling, 0, left.paralysis, bonus.left, true, true);
  const initialRight = powers(right, rightRolling, 0, right.paralysis, bonus.right, false, true);
  const first = exchange(initialLeft, initialRight);
  operations += initialLeft.length + initialRight.length;
  const result: PreciseClashResult = {
    win: 0, lose: 0, void: 0, unresolved: 0,
    opening: { ...first, leftRange: [initialLeft[0].power, initialLeft.at(-1)!.power], rightRange: [initialRight[0].power, initialRight.at(-1)!.power] },
    leftWinsByRemaining: Array(left.coins.length + 1).fill(0), rightWinsByRemaining: Array(right.coins.length + 1).fill(0),
    offenseBonus: bonus, rounds: 0, processedStates: 0, operations: 0, stoppedBy: "complete", probabilityMass: 0,
  };
  let states = new Map<string, State>();
  const initial = { leftLost: 0, rightLost: 0, leftParalysis: left.paralysis, rightParalysis: right.paralysis, chance: 1 };
  states.set(stateKey(initial), initial);
  for (let round = 0; round < maxRounds && states.size > 0; round += 1) {
    const next = new Map<string, State>();
    let stopped = false;
    function transfer(state: Omit<State, "chance">, chance: number) {
      if (chance <= 0) return;
      if (state.rightLost === right.coins.length) {
        result.win += chance;
        result.leftWinsByRemaining[left.coins.length - state.leftLost] += chance;
      } else if (state.leftLost === left.coins.length) {
        result.lose += chance;
        result.rightWinsByRemaining[right.coins.length - state.rightLost] += chance;
      } else {
        const key = stateKey(state);
        const previous = next.get(key);
        if (previous) previous.chance += chance;
        else next.set(key, { ...state, chance });
      }
    }
    for (const state of states.values()) {
      if (stopped || result.processedStates >= maxStates || operations >= maxOperations) {
        result.unresolved += state.chance;
        stopped = true;
        continue;
      }
      const leftCount = leftRolling[state.leftLost].length, rightCount = rightRolling[state.rightLost].length;
      const key = `${state.leftLost}:${state.rightLost}:${Math.min(state.leftParalysis, leftCount)}:${Math.min(state.rightParalysis, rightCount)}:${round === 0}`;
      let odds = exchanges.get(key);
      if (!odds) {
        const a = powers(left, leftRolling, state.leftLost, state.leftParalysis, bonus.left, true, round === 0);
        const b = powers(right, rightRolling, state.rightLost, state.rightParalysis, bonus.right, false, round === 0);
        odds = exchange(a, b);
        operations += a.length + b.length;
        exchanges.set(key, odds);
      }
      if (operations > maxOperations) {
        result.unresolved += state.chance;
        stopped = true;
        continue;
      }
      result.processedStates += 1;
      const after = { ...state, leftParalysis: Math.max(0, state.leftParalysis - leftCount), rightParalysis: Math.max(0, state.rightParalysis - rightCount) };
      transfer({ ...after, rightLost: state.rightLost + 1 }, state.chance * odds.win);
      transfer({ ...after, leftLost: state.leftLost + 1 }, state.chance * odds.lose);
      transfer(after, state.chance * odds.tie);
    }
    result.rounds = round + 1;
    if (stopped) {
      result.unresolved += [...next.values()].reduce((sum, state) => sum + state.chance, 0);
      result.stoppedBy = "resource-limit";
      states.clear();
      break;
    }
    states = next;
  }
  const remaining = [...states.values()].reduce((sum, state) => sum + state.chance, 0);
  if (maxRounds === LIMBUS_CLASH_LIMITS.rounds) result.void = remaining;
  else if (remaining > 0) {
    result.unresolved += remaining;
    result.stoppedBy = "round-limit";
  }
  result.operations = operations;
  result.probabilityMass = result.win + result.lose + result.void + result.unresolved;
  return result;
}

/** Conditional text is not executed. Only explicit catalog stats/coin types are imported. */
export function clashSideFromSkill(skill: LimbusSkill, level = 65): PreciseClashSide {
  integer(level, 1, LIMBUS_CLASH_LIMITS.offenseLevel, "인격 레벨");
  if (skill.noClash) throw new RangeError("합을 진행할 수 없는 스킬입니다.");
  if (skill.coinTypes?.some(kind => kind !== "normal" && kind !== "unbreakable")) throw new RangeError("이 스킬의 특수 코인 규칙은 수동 확인이 필요합니다.");
  const side: PreciseClashSide = {
    basePower: skill.basePower,
    coins: Array.from({ length: skill.coins }, (_, index) => ({ power: skill.coinPower, kind: skill.coinTypes?.[index] === "unbreakable" ? "unbreakable" : "normal", attackReuses: 0 })),
    sanity: 0, paralysis: 0, offenseLevel: Math.max(0, level + (skill.levelCorrection ?? 0)),
    baseModifier: 0, coinModifier: 0, finalModifier: 0, clashModifier: 0,
  };
  snapshot(side);
  return side;
}

export function clashAttackRemainder(side: PreciseClashSide) {
  // Potential attacks after a full clash loss, before survival/stagger/coin deletion checks.
  const coins = side.coins.filter(coin => coin.kind === "unbreakable");
  return { unbreakable: coins.length, attackReuses: side.coins.reduce((sum, coin) => sum + (coin.attackReuses ?? 0), 0) };
}
