import { describe, expect, it } from "vitest";

import { arknightsAccountStateSchema, futurePlanSchema, operatorProgressSchema, updateArknightsAccountSchema } from "@/modules/arknights/schemas";
import { createEmptyArknightsAccount, createEmptyOperatorProgress } from "@/modules/arknights/state";

describe("Arknights account schema", () => {
  it("accepts independent empty defaults without changing the version", () => {
    const state = createEmptyArknightsAccount();
    expect(arknightsAccountStateSchema.parse(state)).toEqual(state);
    state.inventory.item = 4;
    expect(createEmptyArknightsAccount().inventory).toEqual({});
    const progress = createEmptyOperatorProgress();
    progress.masteries.skill = 3;
    expect(createEmptyOperatorProgress().masteries).toEqual({});
    expect(updateArknightsAccountSchema.parse({ state, expectedUpdatedAt: null })).toEqual({ state, expectedUpdatedAt: null });
    expect(arknightsAccountStateSchema.safeParse({ ...state, version: 2 }).success).toBe(false);
    expect(arknightsAccountStateSchema.safeParse({ ...state, server: "CN" }).success).toBe(false);
  });

  it("rejects unknown nested fields, missing revisions, and unsafe dictionary keys", () => {
    const state = createEmptyArknightsAccount();
    for (const malformed of [
      { ...state, unknown: true },
      { ...state, budget: { ...state.budget, unknown: true } },
      { ...state, farm: { ...state.farm, unknown: true } },
      { ...state, roster: { char_1: { ...createEmptyOperatorProgress(), unknown: true } } },
      { ...state, inventory: JSON.parse('{"__proto__":1}') },
      { ...state, inventory: { ["a".repeat(121)]: 1 } },
    ]) expect(arknightsAccountStateSchema.safeParse(malformed).success).toBe(false);
    expect(updateArknightsAccountSchema.safeParse({ state }).success).toBe(false);
    expect(updateArknightsAccountSchema.safeParse({ state, expectedUpdatedAt: "yesterday" }).success).toBe(false);
    expect(updateArknightsAccountSchema.safeParse({ state, expectedUpdatedAt: null, force: true }).success).toBe(false);
  });

  it.each([-1, 1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])("rejects invalid amounts %s", (value) => {
    expect(arknightsAccountStateSchema.safeParse({ ...createEmptyArknightsAccount(), inventory: { item: value } }).success).toBe(false);
    expect(operatorProgressSchema.safeParse({ ...createEmptyOperatorProgress(), level: value }).success).toBe(false);
  });

  it("bounds collection sizes and rejects duplicate goal/plan ids", () => {
    const state = createEmptyArknightsAccount();
    const goal = { id: "goal-1", operatorId: "char_1", priority: 1, target: createEmptyOperatorProgress() };
    const plan = { id: "plan-1", kind: "banner", title: "예정", date: "2028-02-29", certainty: "estimated", pulls: 0, primeCost: 0 };
    for (const malformed of [
      { ...state, roster: Object.fromEntries(Array.from({ length: 601 }, (_, i) => [`char_${i}`, createEmptyOperatorProgress()])) },
      { ...state, inventory: Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`item_${i}`, 0])) },
      { ...state, goals: [goal, goal] },
      { ...state, goals: Array.from({ length: 601 }, (_, i) => ({ ...goal, id: `goal-${i}` })) },
      { ...state, plans: [plan, plan] },
      { ...state, plans: Array.from({ length: 201 }, (_, i) => ({ ...plan, id: `plan-${i}` })) },
    ]) expect(arknightsAccountStateSchema.safeParse(malformed).success).toBe(false);
  });

  it("requires real YYYY-MM-DD dates and strict plan fields", () => {
    const plan = { id: "plan-1", kind: "skin", title: "의상", date: "2028-02-29", certainty: "confirmed", pulls: 0, primeCost: 18 };
    expect(futurePlanSchema.safeParse(plan).success).toBe(true);
    for (const date of ["2027-02-29", "2028-02-30", "2028-13-01", "2028-2-01", "2028-01-01T00:00:00Z"]) {
      expect(futurePlanSchema.safeParse({ ...plan, date }).success).toBe(false);
    }
    expect(futurePlanSchema.safeParse({ ...plan, notes: "unknown" }).success).toBe(false);
  });
});
