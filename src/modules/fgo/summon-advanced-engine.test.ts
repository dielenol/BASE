import { describe, expect, it } from "vitest";
import { fgoBannerRate, fgoCopyDistribution, fgoElevenPullDistribution, fgoGuaranteedPoolDistribution, fgoOrderedCopyDistribution, fgoOrdinaryDraws, fgoPaidDailyDraws } from "./summon-advanced-engine";

describe("advanced summon distributions", () => {
  it("calculates multiple-copy tails and exact independent mass", () => {
    const result = fgoCopyDistribution(2, 0.5);
    expect(result.exactly).toEqual([0.25, 0.5, 0.25, 0, 0, 0]);
    expect(result.atLeast).toEqual([1, 0.75, 0.25, 0, 0, 0]);
    expect(fgoCopyDistribution(0, 1).atLeast[1]).toBe(0);
    expect(fgoCopyDistribution(10_000, 1).atLeast[5]).toBe(1);
  });
  it("preserves very small multi-copy tails without cancellation", () => {
    const result = fgoCopyDistribution(5, 0.000001);
    expect(result.atLeast[5]).toBeCloseTo(1e-30, 40);
    expect(result.exactly.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
  it("forces repeat pity, resets on every successful target, and honors initial progress", () => {
    expect(fgoCopyDistribution(329, 0, { enabled: true, progress: 0 }).atLeast[1]).toBe(0);
    expect(fgoCopyDistribution(330, 0, { enabled: true, progress: 0 }).atLeast[1]).toBe(1);
    expect(fgoCopyDistribution(659, 0, { enabled: true, progress: 0 }).atLeast[2]).toBe(0);
    expect(fgoCopyDistribution(660, 0, { enabled: true, progress: 0 }).atLeast[2]).toBe(1);
    expect(fgoCopyDistribution(330, 0.008, { enabled: true, progress: 329 }).atLeast[2]).toBeCloseTo(1 - 0.992 ** 329, 10);
    expect(fgoCopyDistribution(5, 1, { enabled: true, progress: 329 }).atLeast[5]).toBe(1);
    expect(fgoCopyDistribution(1649, 0, { enabled: true, progress: 1 }).atLeast[5]).toBe(1);
  });
  it("never applies the ordinary bonus to daily paid summons", () => {
    expect(fgoOrdinaryDraws(30, 0, 0)).toEqual({ base: 10, bonus: 1, draws: 11, quartzSpent: 30 });
    expect(fgoOrdinaryDraws(2, 1, 9).draws).toBe(2);
    expect(fgoPaidDailyDraws(30, 10)).toEqual({ draws: 10, paidQuartzSpent: 10, bonus: 0 });
    expect(fgoPaidDailyDraws(2, 10).draws).toBe(2);
  });
  it("convolves a separately guaranteed pool with only explicitly entered ordinary slots", () => {
    const result = fgoGuaranteedPoolDistribution(1, 5, 1, 1, 0.2);
    expect(result.atLeast[1]).toBeCloseTo(0.36);
    expect(result.atLeast[2]).toBeCloseTo(0.04);
    expect(fgoGuaranteedPoolDistribution(1, 5, 1, 0, 0.008).atLeast[1]).toBeCloseTo(0.2);
  });
  it("combines two guarantees from one pool and distinct additional guarantee pools", () => {
    const two = fgoGuaranteedPoolDistribution(1, 5, 2, 0, 0);
    expect(two.atLeast[1]).toBeCloseTo(0.36);
    expect(two.atLeast[2]).toBeCloseTo(0.04);
    const mixed = fgoGuaranteedPoolDistribution(1, 5, 2, 0, 0, [0.5, 0]);
    expect(mixed.atLeast[1]).toBeCloseTo(0.68);
    expect(mixed.atLeast[2]).toBeCloseTo(0.2);
    expect(mixed.atLeast[3]).toBeCloseTo(0.02);
    expect(mixed.exactly.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1);
    expect(fgoGuaranteedPoolDistribution(1, 1, 5, 0, 0, [1, 1]).atLeast[5]).toBe(1);
    expect(() => fgoGuaranteedPoolDistribution(1, 5, 2, 9999, 0)).toThrow(/총 소환/);
    expect(() => fgoGuaranteedPoolDistribution(1, 5, 1, 9999, 0, [0.5])).toThrow(/총 소환/);
    expect(() => fgoGuaranteedPoolDistribution(1, 5, 1, 0, 0, [NaN])).toThrow(RangeError);
    expect(() => fgoGuaranteedPoolDistribution(1, 5, 1, 0, 0, Array(11).fill(0))).toThrow(RangeError);
  });
  it("uses collection numbers and distinguishes servant and CE groups", () => {
    const groups = [{ isSvt: true, rarity: 5, weight: 0.8, ids: [142, 394] }, { isSvt: false, rarity: 5, weight: 2.8, ids: [142] }];
    expect(fgoBannerRate(groups, 142, true)).toBe(0.4);
    expect(fgoBannerRate(groups, 142, false)).toBe(2.8);
    expect(fgoBannerRate(groups, 999, true)).toBeNull();
  });
  it("includes both configured guarantee slots without adding them to eleven ordinary draws", () => {
    const model = { ordinaryRate: 0, rarityRate: 0.5, servantRate: 0.25, order: ["ordinary", "rarity", "servant"] as const };
    const result = fgoElevenPullDistribution(1, model);
    expect(result.exactly).toEqual([0.375, 0.5, 0.125, 0, 0, 0]);
    expect(fgoElevenPullDistribution(0, model).atLeast[1]).toBe(0);
    expect(fgoElevenPullDistribution(1, { ...model, ordinaryRate: 1, rarityRate: 0, servantRate: 0 }).atLeast[5]).toBe(1);
    expect(fgoElevenPullDistribution(1, { ...model, ordinaryRate: 0.2, rarityRate: 0.2, servantRate: 0.2 }).exactly).toEqual(fgoCopyDistribution(11, 0.2).exactly);
  });
  it("combines every modeled slot with repeating pity and retains the specified ordering", () => {
    const pity = { enabled: true, progress: 329 };
    expect(fgoOrderedCopyDistribution([0, 0.5], pity).atLeast[2]).toBe(0.5);
    expect(fgoOrderedCopyDistribution([0.5, 0], pity).atLeast[2]).toBe(0);
    const model = { ordinaryRate: 0, rarityRate: 0.5, servantRate: 0, order: ["ordinary", "rarity", "servant"] as const };
    expect(fgoElevenPullDistribution(1, model, pity).atLeast[2]).toBe(0.5);
    expect(fgoElevenPullDistribution(1, { ...model, order: ["rarity", "servant", "ordinary"] }, pity).atLeast[2]).toBe(0);
    expect(fgoElevenPullDistribution(60, { ...model, rarityRate: 0 }, { enabled: true, progress: 0 }).atLeast[2]).toBe(1);
    expect(fgoElevenPullDistribution(1, { ...model, rarityRate: 1, servantRate: 1 }, pity).atLeast[3]).toBe(1);
  });
  it("matches an exhaustive path enumeration for heterogeneous slots with near pity", () => {
    const rates = [0.2, 0.7, 0.1, 0.8];
    const expected = [0, 0, 0, 0, 0, 0];
    function enumerate(index: number, progress: number, copies: number, mass: number) {
      if (index === rates.length) { expected[copies] += mass; return; }
      const rate = progress === 329 ? 1 : rates[index];
      enumerate(index + 1, 0, copies + 1, mass * rate);
      enumerate(index + 1, progress + 1, copies, mass * (1 - rate));
    }
    enumerate(0, 327, 0, 1);
    fgoOrderedCopyDistribution(rates, { enabled: true, progress: 327 }).exactly.forEach((value, index) => expect(value).toBeCloseTo(expected[index], 14));
  });
  it("rejects unsafe sizes, rates and impossible pools", () => {
    expect(() => fgoCopyDistribution(10_001, 0.008)).toThrow(RangeError);
    expect(() => fgoCopyDistribution(2, NaN)).toThrow(RangeError);
    expect(() => fgoCopyDistribution(2, 0.1, { enabled: true, progress: 330 })).toThrow(RangeError);
    expect(() => fgoOrdinaryDraws(30_000, 1, 0)).toThrow(RangeError);
    expect(() => fgoGuaranteedPoolDistribution(2, 1, 1, 0, 0)).toThrow(RangeError);
    expect(() => fgoGuaranteedPoolDistribution(0, 0, 1, 0, 0)).toThrow(RangeError);
    const model = { ordinaryRate: 0, rarityRate: 0, servantRate: 0, order: ["ordinary", "rarity", "servant"] as const };
    expect(() => fgoElevenPullDistribution(910, model)).toThrow(RangeError);
    expect(() => fgoElevenPullDistribution(1, { ...model, servantRate: NaN })).toThrow(RangeError);
    expect(() => fgoElevenPullDistribution(1, { ...model, order: ["ordinary", "rarity", "rarity"] })).toThrow(RangeError);
  });
});
