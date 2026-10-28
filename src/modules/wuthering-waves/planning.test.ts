import { describe, expect, it } from "vitest";
import { equippedWuwaEchoes, planWuwaTraining, suggestWuwaEchoes } from "./planning";
import type { WuwaCatalog } from "./catalog-types";
import type { GameRecordInput } from "@/modules/game-hub/types";
const item = { id: "coin", name: "패각", icon: "/coin.png", rarity: 1, description: "" };
const character = { ...item, id: "c", rarity: 5, elementId: 1, weaponType: 2, ascensions: [{ phase: 0, maxLevel: 20, cost: {} }, { phase: 1, maxLevel: 40, cost: { coin: 5 } }, { phase: 2, maxLevel: 50, cost: { coin: 10 } }], skills: [{ id: "s", name: "스킬", description: "", levelCosts: [{ coin: 3 }, { coin: 7 }] }], nodeCosts: [{ id: "n", name: "특성", cost: { coin: 2 } }] };
const catalog = { characters: [character], weapons: [], items: [item], echoes: [1, 2, 3, 4].map((id) => ({ ...item, id: String(id), cost: 4, sonataIds: ["set"] })), sonatas: [{ ...item, id: "set", effects: [] }] } as unknown as WuwaCatalog;
const draft = (fields = {}, tables = {}): GameRecordInput => ({ title: "빌드", status: "planned", fields: { resonatorId: "c", ...fields }, tables, notes: "" });
describe("명조 육성 비용", () => {
  it("charges only uncompleted ascensions, skill transitions and selected nodes, then subtracts assigned inventory", () => {
    const result = planWuwaTraining(catalog, draft({ phase: "1", targetPhase: "2" }, { skillTargets: [{ skillId: "s", current: "2", target: "3" }], nodeTargets: [{ nodeId: "n" }], trainingInventory: [{ itemId: "coin", owned: "12" }] }));
    expect(result.needs[0]).toMatchObject({ required: 19, owned: 12, deficit: 7 });
    expect(result.errors).toEqual([]);
  });
  it("does not present impossible targets or duplicate inventory as ready", () => {
    const result = planWuwaTraining(catalog, draft({ phase: "2", targetPhase: "1" }, { trainingInventory: [{ itemId: "coin", owned: "10" }, { itemId: "coin", owned: "10" }] }));
    expect(result.errors).toHaveLength(2); expect(result.ready).toBe(false);
  });
  it("reports a missing cost instead of treating it as free", () => {
    expect(planWuwaTraining(catalog, draft({}, { skillTargets: [{ skillId: "s", current: "1", target: "10" }] })).errors.length).toBeGreaterThan(0);
  });
});
describe("명조 에코 장착", () => {
  it("optimizes five distinct species under 12 cost and an optional sonata constraint", () => {
    const echoes = [4, 3, 3, 1, 1, 4].map((cost, i) => ({ ...item, id: String(i), cost, sonataIds: ["set", "other"] }));
    const candidate = (i: number, crit: string, id = String(i)) => ({ id, echoId: String(i), setId: "set", critRate: crit });
    const record = draft({}, { echoCandidates: [...echoes.map((_, i) => candidate(i, String(i + 1))), candidate(0, "10", "better")] });
    const result = suggestWuwaEchoes({ ...catalog, echoes }, record)!;
    expect(result.ids).toHaveLength(5);
    expect(result.ids).toContain("better"); expect(result.ids).not.toContain("0");
    expect(result.ids).not.toContain("5");
    expect(result.score).toBe(48);
    expect(suggestWuwaEchoes({ ...catalog, echoes }, record, "other")).toBeNull();
  });
  it("does not recommend ambiguous candidate IDs from legacy records", () => {
    const echoes = Array.from({ length: 6 }, (_, index) => ({ ...item, id: String(index), cost: 1, sonataIds: ["set"] }));
    const candidates = echoes.map((echo, index) => ({ id: index < 2 ? "duplicate" : `candidate${index}`, echoId: echo.id, setId: "set", critRate: "10" }));
    expect(suggestWuwaEchoes({ ...catalog, echoes }, draft({}, { echoCandidates: candidates }))).toBeNull();
  });
  it("validates the cost cap and prevents duplicate species from inflating sets", () => {
    const candidates = [1, 2, 3, 4].map((id) => ({ id: `a${id}`, echoId: String(id), setId: "set" }));
    const result = equippedWuwaEchoes(catalog, draft({}, { echoCandidates: candidates, equippedEchoes: candidates.map((row, i) => ({ slot: String(i + 1), candidateId: row.id })) }));
    expect(result.cost).toBe(16); expect(result.errors).toContain("에코 총 코스트는 12 이하여야 합니다.");
    const duplicate = equippedWuwaEchoes(catalog, draft({}, { echoCandidates: [candidates[0]], equippedEchoes: [{ slot: "1", candidateId: "a1" }, { slot: "2", candidateId: "a1" }] }));
    expect(duplicate.sets[0].count).toBe(1); expect(duplicate.errors.length).toBe(2);
  });
});
