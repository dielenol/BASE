import { describe, expect, it, vi } from "vitest";

import { ARKNIGHTS_CATALOG } from "./catalog";
import type { ArknightsOperator } from "./catalog-types";
import { arknightsAccountStateSchema, arknightsAccountWriteStateSchema } from "./schemas";
import { createEmptyArknightsAccount, createEmptyOperatorProgress, type OperatorProgress } from "./state";
import { validateArknightsAccountState } from "./validation";

const operator = ARKNIGHTS_CATALOG.operators.find((entry) => entry.rarity === 6 && entry.modules.length)!;
const lowRarity = ARKNIGHTS_CATALOG.operators.find((entry) => entry.rarity === 1)!;
const item = ARKNIGHTS_CATALOG.items[0];

function stateWithProgress(value: OperatorProgress, selected: ArknightsOperator = operator) {
  return { ...createEmptyArknightsAccount(), roster: { [selected.id]: value } };
}

describe("Arknights catalog validation", () => {
  it("accepts empty state and valid operator training milestones without mutating input", () => {
    const empty = createEmptyArknightsAccount();
    expect(validateArknightsAccountState(empty)).toEqual(empty);
    const progress = { ...createEmptyOperatorProgress(), elite: 2, level: 90, skillLevel: 7, potential: 6, masteries: { [operator.skills[0].id]: 3 }, modules: { [operator.modules[0].id]: 3 } };
    const state = stateWithProgress(progress);
    state.inventory[item.id] = 1_000_000_000;
    state.goals.push({ id: "goal-1", operatorId: operator.id, target: progress, priority: 0 });
    state.plans.push({ id: "plan-1", kind: "banner", title: "계획", date: "2027-01-01", certainty: "estimated", pulls: 100, primeCost: 0, operatorId: operator.id });
    const original = structuredClone(state);
    expect(validateArknightsAccountState(state)).toEqual(original);
    expect(state).toEqual(original);
    expect(validateArknightsAccountState(stateWithProgress(createEmptyOperatorProgress(), lowRarity))).toBeDefined();
    const sharedSkillOperator = ARKNIGHTS_CATALOG.operators.find((entry) => entry.rarity === 6 && entry.skills.some((skill) => skill.id.includes("[")))!;
    const sharedSkill = sharedSkillOperator.skills.find((skill) => skill.id.includes("["))!;
    expect(validateArknightsAccountState(stateWithProgress({ ...progress, masteries: { [sharedSkill.id]: 3 }, modules: {} }, sharedSkillOperator))).toBeDefined();
  });

  it("rejects unknown operator/item ids in roster, inventory, goals and future plans", () => {
    const state = createEmptyArknightsAccount();
    for (const invalid of [
      { ...state, roster: { unknown: createEmptyOperatorProgress() } },
      { ...state, inventory: { unknown: 0 } },
      { ...state, goals: [{ id: "goal-1", operatorId: "unknown", target: createEmptyOperatorProgress(), priority: 0 }] },
      { ...state, plans: [{ id: "plan-1", kind: "banner" as const, title: "계획", date: "2027-01-01", certainty: "estimated" as const, pulls: 0, primeCost: 0, operatorId: "unknown" }] },
    ]) expect(() => validateArknightsAccountState(invalid)).toThrow();
  });

  it("rejects skill/module ids belonging to no operator or another operator even at rank zero", () => {
    const other = ARKNIGHTS_CATALOG.operators.find((entry) => entry.id !== operator.id && entry.skills.length && entry.modules.length)!;
    for (const progress of [
      { ...createEmptyOperatorProgress(), masteries: { unknown: 0 } },
      { ...createEmptyOperatorProgress(), modules: { unknown: 0 } },
      { ...createEmptyOperatorProgress(), masteries: { [other.skills[0].id]: 0 } },
      { ...createEmptyOperatorProgress(), modules: { [other.modules[0].id]: 0 } },
    ]) expect(() => validateArknightsAccountState(stateWithProgress(progress))).toThrow();
  });

  it("rejects impossible elite, level, skill, potential, mastery and module progress in roster and goals", () => {
    const ready = { ...createEmptyOperatorProgress(), elite: 2, level: 90, skillLevel: 7 };
    const skill = operator.skills[0].id;
    const equipment = operator.modules[0].id;
    for (const progress of [
      { ...ready, elite: 3 }, { ...ready, level: 0 }, { ...ready, level: 91 },
      { ...ready, skillLevel: 0 }, { ...ready, skillLevel: 8 },
      { ...ready, potential: 0 }, { ...ready, potential: 7 },
      { ...ready, elite: 0, level: 1, skillLevel: 5 },
      { ...ready, masteries: { [skill]: 4 } },
      { ...ready, elite: 1, level: 1, masteries: { [skill]: 1 } },
      { ...ready, skillLevel: 6, masteries: { [skill]: 1 } },
      { ...ready, modules: { [equipment]: 4 } },
      { ...ready, level: operator.modules[0].unlockLevel - 1, modules: { [equipment]: 1 } },
      { ...ready, elite: 1, level: 80, modules: { [equipment]: 1 } },
    ]) {
      expect(() => validateArknightsAccountState(stateWithProgress(progress))).toThrow();
      const state = createEmptyArknightsAccount();
      state.goals.push({ id: "goal-1", operatorId: operator.id, target: progress, priority: 0 });
      expect(() => validateArknightsAccountState(state)).toThrow();
    }
    expect(() => validateArknightsAccountState(stateWithProgress({ ...createEmptyOperatorProgress(), elite: 1 }, lowRarity))).toThrow();
  });

  it("limits writes while retaining the structural read schema for existing records", () => {
    const state = createEmptyArknightsAccount();
    const plan = { id: "plan-1", kind: "banner" as const, title: "계획", date: "2027-01-01", certainty: "estimated" as const, pulls: 0, primeCost: 0 };
    for (const excessive of [
      { ...state, inventory: { [item.id]: 1_000_000_001 } },
      { ...state, budget: { ...state.budget, orundum: 1_000_000_001 } },
      { ...state, budget: { ...state.budget, originium: 1_000_001 } },
      { ...state, budget: { ...state.budget, tickets: 1_000_001 } },
      { ...state, budget: { ...state.budget, dailyOrundum: 1_000_001 } },
      { ...state, budget: { ...state.budget, weeklyOrundum: 1_000_001 } },
      { ...state, farm: { ...state.farm, sanityBudget: 1_000_001 } },
      { ...state, plans: [{ ...plan, pulls: 1_000_001 }] },
      { ...state, plans: [{ ...plan, primeCost: 1_000_001 }] },
    ]) {
      expect(arknightsAccountStateSchema.safeParse(excessive).success).toBe(true);
      expect(arknightsAccountWriteStateSchema.safeParse(excessive).success).toBe(false);
      expect(() => validateArknightsAccountState(excessive)).toThrow();
    }
  });
});

const routeMocks = vi.hoisted(() => ({ save: vi.fn(), get: vi.fn(), user: vi.fn(async () => ({ id: "test-owner" })) }));
vi.mock("@/modules/arknights/repository", () => ({ saveArknightsAccount: routeMocks.save, getArknightsAccount: routeMocks.get }));
vi.mock("@/modules/auth/session", () => ({ requireUser: routeMocks.user, AuthenticationError: class AuthenticationError extends Error {} }));

describe("Arknights account request boundary", () => {
  it("returns 400 for malformed JSON and never invokes persistence", async () => {
    const { PUT } = await import("@/app/api/v1/arknights/account/route");
    const response = await PUT(new Request("https://life-os.test/api/v1/arknights/account", { method: "PUT", body: "{" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "INVALID_JSON" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(routeMocks.save).not.toHaveBeenCalled();
  });

  it("rejects oversized bodies before parsing or persistence", async () => {
    const { PUT } = await import("@/app/api/v1/arknights/account/route");
    const response = await PUT(new Request("https://life-os.test/api/v1/arknights/account", { method: "PUT", headers: { "content-length": "2000001" }, body: "{}" }));
    expect(response.status).toBe(413);
    expect(routeMocks.save).not.toHaveBeenCalled();
  });
});
