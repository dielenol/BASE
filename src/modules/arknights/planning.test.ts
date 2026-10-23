import { describe, expect, it } from "vitest";

import { ARKNIGHTS_CATALOG } from "./catalog";
import type { ArknightsCatalog, ArknightsStage } from "./catalog-types";
import { calculateTrainingPlan, forecastBudget, getRecruitmentResults, recommendFarming } from "./planning";
import { createEmptyArknightsAccount, createEmptyOperatorProgress, type OperatorProgress } from "./state";

const exusiai = ARKNIGHTS_CATALOG.operators.find((operator) => operator.id === "char_103_angel")!;

function training(current: Partial<OperatorProgress>, targets: Partial<OperatorProgress>[]) {
  const state = createEmptyArknightsAccount();
  state.roster[exusiai.id] = { ...createEmptyOperatorProgress(), ...current };
  state.goals = targets.map((target, index) => ({ id: `goal-${index}`, operatorId: exusiai.id, priority: index, target: { ...createEmptyOperatorProgress(), ...target } }));
  return state;
}

describe("Arknights training calculations", () => {
  it("prices real Exusiai E0 level 1 to 2 as 100 EXP and 30 LMD", () => {
    const state = training({}, [{ level: 2 }]);
    const original = structuredClone(state);
    const result = calculateTrainingPlan(ARKNIGHTS_CATALOG, state);
    expect(result.experience).toEqual({ required: 100, owned: 0, missing: 100 });
    expect(result.goals[0].costs).toEqual({ "4001": 30 });
    expect(result.warnings).toEqual([]);
    expect(state).toEqual(original);
  });

  it("charges the fixed promotion cost exactly once from max E0 to E1 level 1", () => {
    const result = calculateTrainingPlan(ARKNIGHTS_CATALOG, training({ level: 50 }, [{ elite: 1, level: 1 }, { elite: 1, level: 1 }]));
    expect(result.goals[0].costs).toEqual({ "3241": 5, "4001": 30_000, "30012": 12, "30052": 4 });
    expect(result.goals[1].costs).toEqual({});
    expect(result.experience.required).toBe(0);
    expect(result.materials.find((item) => item.itemId === "4001")?.required).toBe(30_000);
  });

  it("prices sequential milestones once and applies shared stock to the combined need", () => {
    const state = training({}, [{ level: 2 }, { level: 3 }, { level: 2 }]);
    state.inventory = { "4001": 40, "2001": 1 };
    const result = calculateTrainingPlan(ARKNIGHTS_CATALOG, state);
    expect(result.goals.map((goal) => goal.experience)).toEqual([100, 117, 0]);
    expect(result.goals.map((goal) => goal.costs["4001"] ?? 0)).toEqual([30, 36, 0]);
    expect(result.experience).toEqual({ required: 217, owned: 200, missing: 17 });
    expect(result.materials.find((item) => item.itemId === "4001")).toEqual({ itemId: "4001", required: 66, owned: 40, missing: 26 });
    expect(result.farmNeeds.find((item) => item.itemId === "4001")?.quantity).toBe(26);
  });

  it("reserves direct inventory before crafting and never consumes the same stock twice", () => {
    const catalog: ArknightsCatalog = {
      ...ARKNIGHTS_CATALOG,
      operators: [{ ...exusiai, skillCosts: [{ high: 2, low: 4, "4001": 100 }] }],
      items: [
        { id: "high", name: "상위", rarity: 4, type: "MATERIAL", icon: "", recipe: { low: 3 }, recipeLmd: 10 },
        { id: "low", name: "하위", rarity: 2, type: "MATERIAL", icon: "" },
        { id: "4001", name: "용문폐", rarity: 4, type: "GOLD", icon: "" },
      ],
    };
    const state = training({}, [{ skillLevel: 2 }]);
    state.inventory = { high: 1, low: 5, "4001": 100 };
    const result = calculateTrainingPlan(catalog, state);
    expect(result.crafting).toEqual([{ itemId: "high", quantity: 1 }]);
    expect(result.farmNeeds).toEqual(expect.arrayContaining([{ itemId: "low", quantity: 2 }, { itemId: "4001", quantity: 10 }]));
    expect(result.farmNeeds).toHaveLength(2);
    expect(result.materials.find((item) => item.itemId === "low")).toEqual({ itemId: "low", required: 4, owned: 5, missing: 0 });
    expect(state.inventory).toEqual({ high: 1, low: 5, "4001": 100 });
  });

  it.each([
    { elite: 3 }, { level: 51 }, { skillLevel: 0 }, { potential: 7 },
    { masteries: { [exusiai.skills[0].id]: 1 } },
    { modules: { [exusiai.modules[0].id]: 1 } },
  ])("reports invalid progress without returning a deceptively cheap partial plan: %j", (target) => {
    const result = calculateTrainingPlan(ARKNIGHTS_CATALOG, training({}, [{ level: 2, ...target }]));
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.goals[0].costs).toEqual({});
    expect(result.goals[0].experience).toBe(0);
    expect(result.materials).toEqual([]);
    expect(result.experience.required).toBe(0);
  });

  it("also refuses invalid current progress and incomplete level cost data", () => {
    const invalidCurrent = calculateTrainingPlan(ARKNIGHTS_CATALOG, training({ level: 999 }, [{ level: 2 }]));
    expect(invalidCurrent.warnings.length).toBeGreaterThan(0);
    expect(invalidCurrent.materials).toEqual([]);
    const incomplete = { ...ARKNIGHTS_CATALOG, level: { ...ARKNIGHTS_CATALOG.level, experience: [[]] } };
    const missingCosts = calculateTrainingPlan(incomplete, training({}, [{ level: 2 }]));
    expect(missingCosts.warnings.length).toBeGreaterThan(0);
    expect(missingCosts.goals[0].costs).toEqual({});
    expect(missingCosts.materials).toEqual([]);
    expect(missingCosts.experience.required).toBe(0);
  });
});

const now = Date.parse("2026-10-23T00:00:00Z");
function stage(id: string, overrides: Partial<ArknightsStage> = {}): ArknightsStage {
  return {
    id, code: id, zone: "test", apCost: 10, stageType: "MAIN", availability: "permanent", startAt: null, endAt: null,
    drops: [{ itemId: "material", quantity: 50, times: 100, start: Date.parse("2025-01-01T00:00:00Z"), end: Date.parse("2025-02-01T00:00:00Z") }],
    ...overrides,
  };
}
function farming(stages: ArknightsStage[]): ArknightsCatalog {
  return { ...ARKNIGHTS_CATALOG, farming: { ...ARKNIGHTS_CATALOG.farming, stages } };
}

describe("Arknights farming schedule and sample evidence", () => {
  it("keeps permanent stages available after their observation interval ends", () => {
    const results = recommendFarming(farming([stage("permanent")]), [{ itemId: "material", quantity: 5 }], "now", now);
    expect(results).toEqual([expect.objectContaining({ stageId: "permanent", available: true, endAt: null, expectedRuns: 10, expectedSanity: 100, samples: 100 })]);
    const activeEvent = stage("active", { availability: "scheduled", startAt: "2026-10-20T00:00:00Z", endAt: "2026-10-25T00:00:00Z", stageType: "ACTIVITY" });
    expect(recommendFarming(farming([activeEvent]), [{ itemId: "material", quantity: 5 }], "now", now)[0]).toMatchObject({ stageId: "active", available: true, isEvent: true });
  });

  it("excludes expired/undated events and includes a future scheduled event only for wait", () => {
    const future = stage("future", { stageType: "ACTIVITY", availability: "scheduled", startAt: "2026-10-30T00:00:00Z", endAt: "2026-11-06T00:00:00Z", apCost: 5 });
    const expired = stage("expired", { stageType: "ACTIVITY", availability: "scheduled", startAt: "2026-10-01T00:00:00Z", endAt: "2026-10-22T00:00:00Z", apCost: 1 });
    const undated = stage("undated", { stageType: "ACTIVITY", availability: "scheduled", apCost: 1 });
    const catalog = farming([stage("permanent"), future, expired, undated]);
    expect(recommendFarming(catalog, [{ itemId: "material", quantity: 5 }], "now", now)[0].stageId).toBe("permanent");
    expect(recommendFarming(catalog, [{ itemId: "material", quantity: 5 }], "wait", now)[0]).toMatchObject({ stageId: "future", available: false, isEvent: true, endAt: Date.parse(future.endAt!) });
    expect(recommendFarming(farming([expired, undated]), [{ itemId: "material", quantity: 5 }], "wait", now)).toEqual([]);
  });

  it("requires at least 100 observations and does not use future sample evidence", () => {
    const underSampled = stage("under", { apCost: 1, drops: [{ itemId: "material", quantity: 99, times: 99, start: 0, end: null }] });
    const futureObservation = stage("future-sample", { apCost: 1, drops: [{ itemId: "material", quantity: 100, times: 100, start: now + 1, end: null }] });
    const results = recommendFarming(farming([underSampled, futureObservation, stage("enough")]), [{ itemId: "material", quantity: 5 }], "wait", now);
    expect(results[0]).toMatchObject({ stageId: "enough", samples: 100 });
  });
});

describe("Arknights recruitment constraints", () => {
  it("allows six stars only with Top Operator tag 11 at exactly nine hours", () => {
    const top = getRecruitmentResults(ARKNIGHTS_CATALOG, ["11"], {}, 9);
    expect(top.length).toBeGreaterThan(0);
    expect(top.flatMap((result) => result.operators).every((operator) => operator.rarity === 6)).toBe(true);
    expect(getRecruitmentResults(ARKNIGHTS_CATALOG, ["11"], {}, 8)).toEqual([]);
    const withoutTop = getRecruitmentResults(ARKNIGHTS_CATALOG, ["2"], {}, 9);
    expect(withoutTop.length).toBeGreaterThan(0);
    expect(withoutTop.flatMap((result) => result.operators).every((operator) => operator.rarity >= 3 && operator.rarity <= 5)).toBe(true);
  });

  it("limits three hour recruitment to rarity four and permits robot tag 28 only below nine hours", () => {
    const short = getRecruitmentResults(ARKNIGHTS_CATALOG, ["2"], {}, 3);
    expect(short.length).toBeGreaterThan(0);
    expect(short.flatMap((result) => result.operators).every((operator) => operator.rarity <= 4)).toBe(true);
    const robots = getRecruitmentResults(ARKNIGHTS_CATALOG, ["28"], {}, 3);
    expect(robots.length).toBeGreaterThan(0);
    expect(robots.flatMap((result) => result.operators).every((operator) => operator.rarity === 1)).toBe(true);
    expect(getRecruitmentResults(ARKNIGHTS_CATALOG, ["28"], {}, 9)).toEqual([]);
  });
});

describe("Arknights budget forecasts", () => {
  it("spends tickets first and keeps originium separate from pull currency", () => {
    const state = createEmptyArknightsAccount();
    state.budget = { orundum: 1200, tickets: 2, originium: 20, dailyOrundum: 0, weeklyOrundum: 0, monthlyCard: false };
    state.plans = [{ id: "plan-1", kind: "banner", title: "모집", date: "2026-01-01", certainty: "estimated", pulls: 3, primeCost: 5 }];
    const result = forecastBudget(state, "2026-01-01");
    expect(result.plans[0]).toMatchObject({ availablePulls: 4, remainingTickets: 0, remainingOrundum: 600, remainingOriginium: 15, shortfallPulls: 0, shortfallOriginium: 0 });
    state.budget = { ...state.budget, orundum: 0, tickets: 0, originium: 1000 };
    expect(forecastBudget(state, "2026-01-01").plans[0]).toMatchObject({ availablePulls: 0, shortfallPulls: 3, remainingOriginium: 995 });
  });

  it("accrues daily, monthly-card and weekly income only once across sorted plans", () => {
    const state = createEmptyArknightsAccount();
    state.budget = { orundum: 0, tickets: 0, originium: 20, dailyOrundum: 100, weeklyOrundum: 700, monthlyCard: true };
    state.plans = [
      { id: "day14", kind: "banner", title: "2주", date: "2026-01-15", certainty: "estimated", pulls: 0, primeCost: 0 },
      { id: "day7a", kind: "skin", title: "1주", date: "2026-01-08", certainty: "confirmed", pulls: 0, primeCost: 5 },
      { id: "day7b", kind: "banner", title: "같은 날짜", date: "2026-01-08", certainty: "estimated", pulls: 1, primeCost: 0 },
    ];
    const result = forecastBudget(state, "2026-01-01");
    expect(result.plans.map((plan) => plan.planId)).toEqual(["day7a", "day7b", "day14"]);
    expect(result.plans.map((plan) => plan.incomeOrundum)).toEqual([2800, 0, 2800]);
    expect(result.plans.at(-1)).toMatchObject({ remainingOrundum: 5000, remainingOriginium: 15 });
    expect(result.totalPlannedPulls).toBe(1);
    expect(result.totalPrimeCost).toBe(5);
  });
});
