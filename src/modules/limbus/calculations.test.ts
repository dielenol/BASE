import { describe, expect, it } from "vitest";

import catalogData from "@/modules/limbus/data/catalog.json";
import { addSelectedDeckGoals, calculateClashProbability, calculateExtractionChance, calculateGoalCost, calculateGrowthPlan, estimateLuxRuns, type LimbusClashSide } from "@/modules/limbus/calculations";
import type { LimbusCatalog } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, type LimbusGoal } from "@/modules/limbus/workspace";

const catalog = catalogData as LimbusCatalog;
const identity = catalog.identities.find((entry) => entry.rarity === 3)!;
const ego = catalog.egos.find((entry) => entry.sinnerId === identity.sinnerId && entry.rank === "ZAYIN")!;
const identityGoal: LimbusGoal = { id: "goal-identity", kind: "identity", targetId: identity.id, level: 65, uptie: 4 };
const egoGoal: LimbusGoal = { id: "goal-ego", kind: "ego", targetId: ego.id, level: 1, uptie: 4 };

describe("Limbus growth costs from the source catalog", () => {
  it("uses cumulative XP and indexes only actual upgrade stages, excluding dispense by default", () => {
    const state = createEmptyLimbusWorkspace();
    state.ownedIdentities[identity.id] = { level: 60, uptie: 3 };
    expect(calculateGoalCost(catalog, state, identityGoal)).toMatchObject({ xp: 48_960, thread: 150, shards: 50, dispenseShards: 0, spinchains: 0, currentLevel: 60, currentStage: 3, targetStage: 4 });
    delete state.ownedIdentities[identity.id];
    expect(calculateGoalCost(catalog, state, identityGoal)).toMatchObject({ xp: 300_589, thread: 250, shards: 50, dispenseShards: 0, owned: false });
    expect(calculateGoalCost(catalog, state, identityGoal, { includeDispense: true })).toMatchObject({ xp: 300_589, thread: 250, shards: 450, dispenseShards: 400 });
  });

  it("never charges a downgrade and reports absent or unsupported source data explicitly", () => {
    const state = createEmptyLimbusWorkspace();
    state.ownedIdentities[identity.id] = { level: 65, uptie: 4 };
    expect(calculateGoalCost(catalog, state, { ...identityGoal, level: 1, uptie: 1 })).toMatchObject({ xp: 0, thread: 0, shards: 0, spinchains: 0 });
    expect(calculateGoalCost(catalog, state, { ...identityGoal, targetId: "missing" }).error).toMatch(/자료에 없는/);
    expect(calculateGoalCost(catalog, state, { ...identityGoal, level: 66 }).error).toMatch(/1~65/);
    expect(calculateGoalCost(catalog, state, { ...identityGoal, uptie: 5 }).error).toMatch(/1~4/);
    const incomplete = { ...catalog, growth: { ...catalog.growth, xp: [] } };
    expect(calculateGoalCost(incomplete, createEmptyLimbusWorkspace(), identityGoal).error).toMatch(/경험치 자료/);
    const missingStage = { ...catalog, growth: { ...catalog.growth, uptie: {} } };
    expect(calculateGoalCost(missingStage, createEmptyLimbusWorkspace(), identityGoal).error).toMatch(/비용 자료/);
  });

  it("accounts for a fifth EGO stage only when the entry allows it", () => {
    const extended: LimbusCatalog = { ...catalog, egos: [{ ...ego, maxThreadspin: 5 }] };
    const state = createEmptyLimbusWorkspace();
    state.ownedEgos[ego.id] = { threadspin: 4 };
    expect(calculateGoalCost(extended, state, { ...egoGoal, uptie: 5 })).toMatchObject({ xp: 0, thread: 0, shards: 0, spinchains: 125 });
    expect(calculateGoalCost({ ...extended, egos: [{ ...ego, maxThreadspin: 4 }] }, state, { ...egoGoal, uptie: 5 }).error).toMatch(/1~4/);
  });

  it("aggregates shared sinner shards, subtracts resources once and uses only explicitly allocated boxes", () => {
    const state = createEmptyLimbusWorkspace();
    state.goals = [identityGoal, egoGoal];
    state.resources = { ...state.resources, thread: 100, exp: 1_000, shards: { [identity.sinnerId]: 100 }, crates: 10 };
    const plan = calculateGrowthPlan(catalog, state);
    expect(plan.errors).toEqual([]);
    expect(plan.total).toEqual({ xp: 300_589, thread: 440, shards: 130, spinchains: 0 });
    expect(plan.missing).toEqual({ xp: 299_589, thread: 340, spinchains: 0 });
    expect(plan.bySinner[identity.sinnerId]).toMatchObject({ required: 130, owned: 100, missing: 30, allocatedCrates: 0, remaining: 30 });
    const allocated = calculateGrowthPlan(catalog, state, { crateAllocation: { [identity.sinnerId]: 10 } });
    expect(allocated.bySinner[identity.sinnerId]).toMatchObject({ missing: 30, allocatedCrates: 10, estimatedCrateShards: 20, remaining: 10 });
    expect(state.resources.crates).toBe(10);
    expect(calculateGrowthPlan(catalog, state, { crateAllocation: { [identity.sinnerId]: 11 } })).toMatchObject({ allocatedCrates: 0, errors: [expect.stringMatching(/保有|보유/)] });
  });

  it("does not count a target twice, and does not reuse boxes between sinners", () => {
    const second = catalog.identities.find((entry) => entry.rarity === 3 && entry.sinnerId !== identity.sinnerId)!;
    const state = createEmptyLimbusWorkspace();
    state.goals = [{ ...identityGoal, level: 60, uptie: 3 }, { ...identityGoal, id: "duplicate" }, { ...identityGoal, id: "second", targetId: second.id }];
    state.resources.crates = 10;
    const plan = calculateGrowthPlan(catalog, state, { crateAllocation: { [identity.sinnerId]: 8, [second.sinnerId]: 8 } });
    expect(plan.costs).toHaveLength(2);
    expect(plan.total.xp).toBe(601_178);
    expect(plan.allocatedCrates).toBe(0);
    expect(Object.values(plan.bySinner).map((row) => row.estimatedCrateShards)).toEqual([0, 0]);
    expect(plan.errors).toContain("배분한 상자가 보유 상자보다 많습니다.");
  });

  it("creates idempotent goals from the selected deck and preserves existing advanced targets", () => {
    const state = createEmptyLimbusWorkspace();
    const extended: LimbusCatalog = { ...catalog, egos: [{ ...ego, maxThreadspin: 5 }] };
    state.decks = [{ id: "deck", name: "육성할 덱", keyword: "", notes: "", members: [{ sinnerId: identity.sinnerId, identityId: identity.id, egoIds: [ego.id], active: true }] }];
    state.selectedDeckId = "deck";
    state.ownedEgos[ego.id] = { threadspin: 5 };
    const next = addSelectedDeckGoals(extended, state);
    expect(next.goals).toEqual([expect.objectContaining({ kind: "identity", targetId: identity.id, level: 65, uptie: 4 }), expect.objectContaining({ kind: "ego", targetId: ego.id, level: 1, uptie: 5 })]);
    expect(addSelectedDeckGoals(extended, next)).toEqual(next);
    expect(state.goals).toEqual([]);
  });

  it("estimates manual and skip XP runs from distinct source rewards and sums modules before subtracting", () => {
    const row = catalog.growth.xpLux.find((entry) => entry.level === 63)!;
    expect(estimateLuxRuns(90_000, row.experience, row.modules)).toEqual({ runs: 3, modules: 9 });
    expect(estimateLuxRuns(90_000, row.skipExperience, row.modules * 2)).toEqual({ runs: 2, modules: 12 });
    expect(estimateLuxRuns(0, row.experience, row.modules)).toEqual({ runs: 0, modules: 0 });
    expect(estimateLuxRuns(100, 0, 2)).toBeNull();
    expect(estimateLuxRuns(NaN, row.experience, row.modules)).toBeNull();
  });
});

describe("ordinary coin clash probabilities", () => {
  const side: LimbusClashSide = { basePower: 4, coinPower: 3, coins: 1, sanity: 0, modifier: 0 };
  it("has symmetric fair win rates with ties rerolled and conserves probability", () => {
    const result = calculateClashProbability(side, side);
    expect(result.win).toBeCloseTo(0.5, 12);
    expect(result.lose).toBeCloseTo(0.5, 12);
    expect(result.win + result.lose + result.void).toBeCloseTo(1, 12);
    const multi = calculateClashProbability({ ...side, coins: 3, sanity: 45 }, { ...side, coinPower: -2, basePower: 12, coins: 4, sanity: -45 });
    expect(multi.win + multi.lose + multi.void).toBeCloseTo(1, 12);
  });

  it("requires the winner to break every opponent coin and accounts for negative coins", () => {
    const result = calculateClashProbability({ ...side, sanity: 45 }, side);
    expect(result.win).toBeCloseTo(0.95, 12);
    expect(calculateClashProbability({ ...side, sanity: 45 }, { ...side, coins: 2 }).win).toBeLessThan(result.win);
    const negative = { ...side, basePower: 7, coinPower: -3 };
    expect(calculateClashProbability({ ...negative, sanity: -45 }, negative).win).toBeCloseTo(0.95, 12);
  });

  it("returns a 99-round void for unbreakable ties and clamps final power at zero", () => {
    expect(calculateClashProbability({ ...side, coinPower: 0 }, { ...side, coinPower: 0 })).toEqual({ win: 0, lose: 0, void: 1 });
    expect(calculateClashProbability({ ...side, coinPower: 0, modifier: 1 }, { ...side, coinPower: 0 })).toEqual({ win: 1, lose: 0, void: 0 });
    expect(calculateClashProbability({ ...side, basePower: 0, coinPower: -3 }, { ...side, basePower: 0, coinPower: 0 })).toEqual({ win: 0, lose: 0, void: 1 });
  });

  it.each([{ sanity: 46 }, { sanity: -46 }, { coins: 0 }, { coins: 8 }, { basePower: NaN }, { coinPower: Infinity }, { modifier: 0.5 }])("rejects unsupported input %j", (invalid) => {
    expect(() => calculateClashProbability({ ...side, ...invalid }, side)).toThrow(RangeError);
  });
});

describe("independent extraction estimates", () => {
  it("uses at-least-one complement probability and meaningful expected/threshold draws", () => {
    const result = calculateExtractionChance(1, 100);
    expect(result.atLeastOne).toBeCloseTo(1 - 0.99 ** 100, 12);
    expect(result.expectedDraws).toBe(100);
    expect(result.draws90).toBe(230);
    expect(result.draws95).toBe(299);
    expect(calculateExtractionChance(100, 0).atLeastOne).toBe(0);
    expect(calculateExtractionChance(100, 1)).toEqual({ atLeastOne: 1, expectedDraws: 1, draws90: 1, draws95: 1 });
    expect(calculateExtractionChance(0, 100)).toMatchObject({ expectedDraws: null, draws90: null, draws95: null });
    expect(calculateExtractionChance(0, 100).atLeastOne).toBe(0);
    expect(Object.values(calculateExtractionChance(Number.MIN_VALUE, 100)).every((value) => value === null || Number.isFinite(value))).toBe(true);
  });

  it.each([[NaN, 5], [Infinity, 5], [-1, 5], [101, 5], [1, -1], [1, 0.5], [1, 1_000_001]])("rejects invalid probability/draw count %j", (p, n) => {
    expect(() => calculateExtractionChance(p, n)).toThrow(RangeError);
  });
});
