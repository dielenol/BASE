import { describe, expect, it } from "vitest";

import { calculatePreciseClash, clashAttackRemainder, clashOffenseBonus, clashSideFromSkill, DEFAULT_LIMBUS_CLASH_RULES, type LimbusClashRules, type PreciseClashSide } from "./clash";
import type { LimbusSkill } from "./types";

const side = (powers: number[] = [3], patch: Partial<PreciseClashSide> = {}): PreciseClashSide => ({ basePower: 4, sanity: 0, coins: powers.map(power => ({ power, kind: "normal" })), ...patch });

/** Independent oracle: enumerate every heads/tails mask, then recurse over exchanges. */
function bruteForce(a: PreciseClashSide, b: PreciseClashSide, rounds: number, rules = DEFAULT_LIMBUS_CLASH_RULES) {
  function rolls(s: PreciseClashSide, lost: number, paralysis: number, first: boolean): { values: [number, number][]; consumed: number } {
    const coins = s.coins.flatMap((coin, index) => {
      const active = rules.lossOrder === "first" ? index >= lost : index < s.coins.length - lost;
      return active ? [coin.power + (s.coinModifier ?? 0)] : rules.crackedCoins === "reroll-at-one" && coin.kind === "unbreakable" ? [(Math.sign(coin.power)) + (s.coinModifier ?? 0)] : [];
    });
    const p = first ? s.openingHeadsChance ?? s.headsChance ?? (50 + s.sanity) / 100 : s.headsChance ?? (50 + s.sanity) / 100;
    const result: [number, number][] = [];
    for (let mask = 0; mask < 2 ** coins.length; mask += 1) {
      let power = s.basePower + (s.baseModifier ?? 0), chance = 1;
      for (let i = 0; i < coins.length; i += 1) {
        const head = Boolean(mask & (1 << i));
        chance *= head ? p : 1 - p;
        if (head && i >= paralysis) power += coins[i];
      }
      power = Math.max(0, power);
      power = Math.max(0, power + (s.finalModifier ?? 0));
      const opponent = s === a ? b : a;
      const bonus = s.offenseLevel === undefined || opponent.offenseLevel === undefined ? 0 : Math.floor(Math.max(0, s.offenseLevel - opponent.offenseLevel) / 3);
      result.push([Math.max(0, power + (s.clashModifier ?? 0) + bonus), chance]);
    }
    return { values: result, consumed: coins.length };
  }
  const memo = new Map<string, { win: number; lose: number; unresolved: number }>();
  function visit(lostA: number, lostB: number, paraA: number, paraB: number, remaining: number): { win: number; lose: number; unresolved: number } {
    if (lostA === a.coins.length) return { win: 0, lose: 1, unresolved: 0 };
    if (lostB === b.coins.length) return { win: 1, lose: 0, unresolved: 0 };
    if (!remaining) return { win: 0, lose: 0, unresolved: 1 };
    const key = [lostA, lostB, paraA, paraB, remaining].join(":");
    const cached = memo.get(key);
    if (cached) return cached;
    const answer = { win: 0, lose: 0, unresolved: 0 };
    const left = rolls(a, lostA, paraA, remaining === rounds), right = rolls(b, lostB, paraB, remaining === rounds);
    for (const [powerA, chanceA] of left.values) for (const [powerB, chanceB] of right.values) {
      const future = visit(lostA + Number(powerA < powerB), lostB + Number(powerA > powerB), Math.max(0, paraA - left.consumed), Math.max(0, paraB - right.consumed), remaining - 1);
      for (const key of ["win", "lose", "unresolved"] as const) answer[key] += future[key] * chanceA * chanceB;
    }
    memo.set(key, answer);
    return answer;
  }
  return visit(0, 0, a.paralysis ?? 0, b.paralysis ?? 0, rounds);
}

describe("full clash probability with paralysis and explicit coin rules", () => {
  it("matches an independent enumeration of heterogeneous, negative, modified and paralyzed flips", () => {
    const a = side([-4, 2, 7], { basePower: 5, sanity: -17, paralysis: 4, offenseLevel: 65, baseModifier: -2, finalModifier: 1, clashModifier: -1, openingHeadsChance: 0.25 });
    a.coins = a.coins.map((coin, i) => ({ ...coin, kind: i === 0 ? "unbreakable" : "normal" }));
    const b = side([3, -2], { basePower: 8, sanity: 28, paralysis: 1, offenseLevel: 61, coinModifier: -1 });
    for (const lossOrder of ["first", "last"] as const) for (const crackedCoins of ["attack-only", "reroll-at-one"] as const) {
      const rules: LimbusClashRules = { lossOrder, crackedCoins };
      const actual = calculatePreciseClash(a, b, { rules, maxRounds: 5 });
      const expected = bruteForce(a, b, 5, rules);
      expect(actual.win).toBeCloseTo(expected.win, 12);
      expect(actual.lose).toBeCloseTo(expected.lose, 12);
      expect(actual.unresolved).toBeCloseTo(expected.unresolved, 12);
      expect(actual.probabilityMass).toBeCloseTo(1, 12);
    }
  });

  it("agrees with brute force across small deterministic and random-odds boundary cases", () => {
    let seed = 731;
    function pick(max: number) { seed = (seed * 16_807) % 2_147_483_647; return seed % max; }
    for (let example = 0; example < 20; example += 1) {
      function smallSide() {
        const value = side(Array.from({ length: 1 + pick(3) }, () => pick(9) - 4), { basePower: pick(8) - 2, paralysis: pick(5), headsChance: [0, 0.05, 0.5, 0.95, 1][pick(5)], finalModifier: pick(5) - 2 });
        value.coins = value.coins.map(coin => ({ ...coin, kind: pick(2) ? "unbreakable" : "normal" }));
        return value;
      }
      const a = smallSide(), b = smallSide();
      const rules: LimbusClashRules = { lossOrder: pick(2) ? "first" : "last", crackedCoins: pick(2) ? "attack-only" : "reroll-at-one" };
      const actual = calculatePreciseClash(a, b, { rules, maxRounds: 4 });
      const expected = bruteForce(a, b, 4, rules);
      for (const key of ["win", "lose", "unresolved"] as const) expect(actual[key]).toBeCloseTo(expected[key], 12);
      expect(actual.probabilityMass).toBeCloseTo(1, 12);
    }
  });

  it("distinguishes the first exchange from winning an entire multi-coin clash", () => {
    const result = calculatePreciseClash(side([10], { basePower: 15 }), side([4, 4, 4, 4], { basePower: 10 }));
    expect(result.opening).toMatchObject({ win: 0.625, lose: 0.375, tie: 0 });
    expect(result.win).toBeCloseTo(0.625 * 0.75 * 0.875, 14);
    expect(result.unresolved).toBe(0);
    expect(result.leftWinsByRemaining[1]).toBeCloseTo(result.win, 14);
  });

  it("consumes paralysis for every flipped coin on both wins and losses", () => {
    const a = side([4, 4, 4], { paralysis: 3, headsChance: 1 });
    const b = side([0], { basePower: 5 });
    const result = calculatePreciseClash(a, b);
    expect(result.opening.lose).toBe(1);
    expect(result.win).toBe(1);
    expect(result.rounds).toBe(2);
    expect(result.leftWinsByRemaining[2]).toBe(1);
    expect(calculatePreciseClash(b, a).lose).toBe(1);
  });

  it("consumes paralysis on ties rather than treating the tie as a stationary state", () => {
    const result = calculatePreciseClash(side([4, 4], { paralysis: 2, headsChance: 1 }), side([0]));
    expect(result.opening.tie).toBe(1);
    expect(result.win).toBe(1);
    expect(result.rounds).toBe(2);
  });

  it("suppresses negative coin power even when heads are certain", () => {
    const negative = side([-3], { basePower: 7, headsChance: 1 });
    const opponent = side([0], { basePower: 5 });
    expect(calculatePreciseClash(negative, opponent).lose).toBe(1);
    expect(calculatePreciseClash({ ...negative, paralysis: 1 }, opponent).win).toBe(1);
  });

  it("makes coin-loss order material for heterogeneous coins", () => {
    const a = side([-10, 5], { basePower: 0, headsChance: 1 });
    const b = side([0], { basePower: 1 });
    expect(calculatePreciseClash(a, b).win).toBe(1);
    expect(calculatePreciseClash(a, b, { rules: { ...DEFAULT_LIMBUS_CLASH_RULES, lossOrder: "last" } }).lose).toBe(1);
  });

  it("preserves a red coin for attack while its clash-exclusion model matches normal coin odds", () => {
    const a = side([-10, 5], { basePower: 10, headsChance: 1 });
    const red = { ...a, coins: a.coins.map((coin, i) => ({ ...coin, kind: i === 0 ? "unbreakable" as const : "normal" as const, attackReuses: 3 })) };
    const opponent = side([0], { basePower: 14 });
    expect(calculatePreciseClash(red, opponent)).toEqual(calculatePreciseClash(a, opponent));
    expect(clashAttackRemainder(red)).toEqual({ unbreakable: 1, attackReuses: 6 });
    const comparison = calculatePreciseClash(red, opponent, { rules: { lossOrder: "first", crackedCoins: "reroll-at-one" } });
    expect(comparison.win).toBe(0);
    expect(comparison.void).toBe(1);
  });

  it("does not use attack-only reuse counts or on-hit effects as extra clash coins", () => {
    const a = side([3, 3]);
    const reused = { ...a, coins: a.coins.map(coin => ({ ...coin, attackReuses: 10 })) };
    expect(calculatePreciseClash(reused, side([2]))).toEqual(calculatePreciseClash(a, side([2])));
  });

  it.each([[-45, 0.05], [0, 0.5], [45, 0.95]])("uses sanity %s as heads probability %s", (sanity, chance) => {
    const result = calculatePreciseClash(side([2], { sanity }), side([0], { basePower: 5 }));
    expect(result.opening.win).toBeCloseTo(chance, 15);
    expect(result.win).toBeCloseTo(chance, 15);
  });

  it("supports forced heads/tails and an opening-only chance override", () => {
    const fixed = side([4, 4], { headsChance: 1, openingHeadsChance: 0 });
    const result = calculatePreciseClash(fixed, side([0], { basePower: 5 }));
    expect(result.opening.lose).toBe(1);
    expect(result.win).toBe(1);
    expect(calculatePreciseClash(side([4], { headsChance: 0 }), side([0], { basePower: 5 })).lose).toBe(1);
  });

  it("keeps symmetric outcomes symmetric with ties, paralysis and negative coins", () => {
    const a = side([-5, 3, -2], { basePower: 11, sanity: -24, paralysis: 4 });
    const result = calculatePreciseClash(a, a);
    expect(result.win).toBeCloseTo(result.lose, 12);
    expect(result.probabilityMass).toBeCloseTo(1, 12);
    expect(result.unresolved).toBe(0);
    expect(result.void).toBeGreaterThanOrEqual(0);
  });

  it("counts ties through 99 exchanges and gives them no invented 50/50 winner", () => {
    const certainTie = calculatePreciseClash(side([0]), side([0]));
    expect(certainTie).toMatchObject({ win: 0, lose: 0, void: 1, unresolved: 0, rounds: 99, stoppedBy: "complete" });
    const probabilistic = calculatePreciseClash(side(), side());
    expect(probabilistic.void).toBeCloseTo(0.5 ** 99, 40);
    expect(probabilistic.win).toBeCloseTo(0.5, 14);
  });

  it("keeps calculation cutoff and resource limits distinct from the game's cancellation", () => {
    const a = side([3, 3]);
    for (const options of [{ maxRounds: 1 }, { maxStates: 1 }, { maxOperations: 1 }]) {
      const result = calculatePreciseClash(a, a, options);
      expect(result.unresolved).toBe(1);
      expect(result.void).toBe(0);
      expect(result.win).toBe(0);
      expect(result.probabilityMass).toBe(1);
    }
    const extremes = calculatePreciseClash(side(Array.from({ length: 12 }, (_, i) => i % 2 ? i * 7 : -i * 7), { paralysis: 999 }), side(Array(12).fill(100), { paralysis: 999 }));
    expect(extremes.probabilityMass).toBeCloseTo(1, 12);
    expect(extremes.processedStates).toBeLessThanOrEqual(40_000);
    expect(Number.isFinite(extremes.win)).toBe(true);
  });

  it("applies separate zero floors before final and clash modifiers", () => {
    const zero = side([0], { basePower: 0 });
    expect(calculatePreciseClash(side([-10], { basePower: 1, headsChance: 1, finalModifier: 2 }), side([0], { basePower: 1 })).win).toBe(1);
    expect(calculatePreciseClash(side([0], { basePower: -5, finalModifier: -2, clashModifier: 1 }), zero).win).toBe(1);
    expect(calculatePreciseClash(side([0], { basePower: 0, clashModifier: -10 }), zero).void).toBe(1);
    expect(calculatePreciseClash(side([2, -1], { baseModifier: 1, coinModifier: 2, finalModifier: 1, clashModifier: 1, headsChance: 1 }), zero).opening.leftRange).toEqual([12, 12]);
  });
});

describe("offense level and catalog import", () => {
  it.each([[0, 0], [1, 0], [2, 0], [3, 1], [4, 1], [5, 1], [6, 2], [8, 2], [9, 3]])("floors a positive offense difference %s to %s", (difference, expected) => {
    expect(clashOffenseBonus(65 + difference, 65)).toEqual({ left: expected, right: 0 });
    expect(clashOffenseBonus(65, 65 + difference)).toEqual({ left: 0, right: expected });
  });
  it("does not apply a level bonus with one unknown level", () => {
    expect(clashOffenseBonus(65)).toEqual({ left: 0, right: 0 });
    expect(clashOffenseBonus(undefined, 80)).toEqual({ left: 0, right: 0 });
  });

  const skill: LimbusSkill = { id: "skill", name: "원문 스킬", basePower: 10, coinPower: -4, coins: 2, description: "[적중시] 이 코인을 재사용", coinTypes: ["normal", "unbreakable"], levelCorrection: 3, uptie: 3 };
  it("imports only explicit stage stats, level correction and per-coin types", () => {
    expect(clashSideFromSkill(skill, 50)).toMatchObject({ basePower: 10, offenseLevel: 53, sanity: 0, coins: [{ power: -4, kind: "normal", attackReuses: 0 }, { power: -4, kind: "unbreakable", attackReuses: 0 }] });
    expect(skill.coinTypes).toEqual(["normal", "unbreakable"]);
  });
  it("rejects unsupported special coins and nonclashable skills instead of silently converting them", () => {
    expect(() => clashSideFromSkill({ ...skill, coinTypes: ["excision", "normal"] })).toThrow("특수 코인");
    expect(() => clashSideFromSkill({ ...skill, noClash: true })).toThrow("합을 진행할 수 없는");
  });

  it.each([{ sanity: 46 }, { sanity: -46 }, { headsChance: 1.01 }, { openingHeadsChance: NaN }, { basePower: Infinity }, { paralysis: -1 }, { paralysis: 1000 }, { offenseLevel: 1.5 }, { coinModifier: 101 }, { coins: [] }, { coins: Array(13).fill({ power: 1 }) }, { coins: [{ power: 101 }] }, { coins: [{ power: 1, attackReuses: 11 }] }])("rejects invalid bounded inputs %j", (patch) => {
    expect(() => calculatePreciseClash(side([3], patch), side())).toThrow(RangeError);
  });
});
