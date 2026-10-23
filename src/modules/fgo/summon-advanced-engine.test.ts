import { describe, expect, it } from "vitest";
import { fgoBannerRate, fgoCopyDistribution, fgoGuaranteedPoolDistribution, fgoOrdinaryDraws, fgoPaidDailyDraws } from "./summon-advanced-engine";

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
  it("uses collection numbers and distinguishes servant and CE groups", () => {
    const groups = [{ isSvt: true, rarity: 5, weight: 0.8, ids: [142, 394] }, { isSvt: false, rarity: 5, weight: 2.8, ids: [142] }];
    expect(fgoBannerRate(groups, 142, true)).toBe(0.4);
    expect(fgoBannerRate(groups, 142, false)).toBe(2.8);
    expect(fgoBannerRate(groups, 999, true)).toBeNull();
  });
  it("rejects unsafe sizes, rates and impossible pools", () => {
    expect(() => fgoCopyDistribution(10_001, 0.008)).toThrow(RangeError);
    expect(() => fgoCopyDistribution(2, NaN)).toThrow(RangeError);
    expect(() => fgoCopyDistribution(2, 0.1, { enabled: true, progress: 330 })).toThrow(RangeError);
    expect(() => fgoOrdinaryDraws(30_000, 1, 0)).toThrow(RangeError);
    expect(() => fgoGuaranteedPoolDistribution(2, 1, 1, 0, 0)).toThrow(RangeError);
    expect(() => fgoGuaranteedPoolDistribution(0, 0, 1, 0, 0)).toThrow(RangeError);
  });
});
