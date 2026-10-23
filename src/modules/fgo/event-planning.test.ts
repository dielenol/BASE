import { describe, expect, it } from "vitest";
import { planFgoEvent, type FgoEventPlanInput } from "./event-planning";
import type { FgoEventData, FgoQuestData } from "./event-types";

const event: FgoEventData = { region: "KR", id: 1, name: "행사", startAt: "2026-10-01", endAt: "2026-10-31", currencies: [], quests: [], sourceUrl: "", notice: "", shop: [
  { id: 11, name: "교환A", detail: "", currencyId: 100, unitCost: 44, quantity: 2, limit: 10, rewardType: "item", rewardIds: [], rewardIcon: null, conditions: [] },
  { id: 12, name: "교환B", detail: "", currencyId: 101, unitCost: 10, quantity: 1, limit: 10, rewardType: "item", rewardIds: [], rewardIcon: null, conditions: [] },
] };
const quest: FgoQuestData = { region: "KR", sourceRegion: "JP", id: 20, phase: 1, name: "노드", ap: 40, recommendLevel: "90", waves: [], sourceUrl: "", notice: "", drops: [
  { type: "item", itemId: 100, quantity: 3, expectedStacks: 11, samples: 100 },
  { type: "item", itemId: 101, quantity: 1, expectedStacks: 5, samples: 100 },
] };
const input: FgoEventPlanInput = { purchases: { "11": 3, "12": 2 }, owned: {}, bonuses: { "100": 1 }, currentAp: 10, remainingHours: 2, maxAp: 140 };
describe("event shop and AP planning", () => {
  it("charges per purchase, applies a flat bonus per drop bundle, and takes the longest concurrent currency goal", () => {
    const plan = planFgoEvent(event, quest, input);
    expect(plan.currencies).toEqual([
      { id: 100, required: 132, owned: 0, missing: 132, expectedPerRun: 44, runs: 3 },
      { id: 101, required: 20, owned: 0, missing: 20, expectedPerRun: 5, runs: 4 },
    ]);
    expect(plan).toMatchObject({ runs: 4, ap: 160, naturalAp: 34, extraAp: 126, goldApples: 1, bronzeApples: 13 });
  });
  it("sums multiple bundle sizes of the same item and excludes CE drops", () => {
    const plan = planFgoEvent(event, { ...quest, drops: [...quest.drops, { type: "item", itemId: 100, quantity: 2, expectedStacks: 2, samples: 100 }, { type: "servant", itemId: 100, quantity: 100, expectedStacks: 50, samples: 100 }] }, input);
    expect(plan.currencies[0].expectedPerRun).toBe(50);
  });
  it("keeps total unknown when a required currency lacks observations, even if other currencies have data", () => {
    const plan = planFgoEvent(event, { ...quest, drops: quest.drops.slice(0, 1) }, input);
    expect(plan).toMatchObject({ runs: null, ap: null, extraAp: null, goldApples: null });
    expect(planFgoEvent(event, null, { ...input, owned: { "100": 999, "101": 999 } })).toMatchObject({ runs: 0, ap: 0, goldApples: 0 });
  });
  it("rejects impossible quantities, fractional/negative bonuses and nonfinite AP inputs", () => {
    for (const change of [{ purchases: { "11": 11 } }, { bonuses: { "100": -1 } }, { bonuses: { "100": 1.5 } }, { currentAp: Infinity }, { maxAp: 0 }]) expect(() => planFgoEvent(event, quest, { ...input, ...change })).toThrow();
    expect(Number.isFinite(planFgoEvent(event, quest, { ...input, maxAp: 1 }).silverApples)).toBe(true);
  });
});
