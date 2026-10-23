import { describe, expect, it } from "vitest";

import { calculateFgoPlan, recommendFgoQuests } from "./domain";
import { emptyFgoAccount, newOwnedServant, type FgoCost, type FgoDetail, type FgoFarmData, type FgoMaterialNeed } from "./types";

const item = { id: 6501, name: "씨앗", icon: "https://static.atlasacademy.io/KR/Items/6501.png" };
const coin = { id: 10010001, name: "코인", icon: "https://static.atlasacademy.io/KR/Coins/100100.png" };
const cost = (count: number, qp: number): FgoCost => ({ items: [{ item, amount: count }], qp });
function detail(id = 100100): FgoDetail {
  return { id, kind: "servant", collectionNo: 2, name: "알트리아", rarity: 5, className: "saber", face: item.icon, atkMax: 10000, hpMax: 15000,
    illustrations: [], skills: [], noblePhantasms: [], ascensionMaterials: { "0": cost(2, 100), "1": cost(4, 200), "2": cost(6, 300), "3": cost(8, 400) },
    skillMaterials: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [String(i + 1), cost(i + 1, (i + 1) * 100)])),
    appendSkillMaterials: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [String(i + 1), cost((i + 1) * 2, (i + 1) * 200)])),
    appendUnlockMaterials: Object.fromEntries(Array.from({ length: 5 }, (_, i) => [String(i), { items: [{ item: coin, amount: 120 }], qp: 0 }])), coin };
}

describe("calculateFgoPlan", () => {
  it("uses start-level cost keys, all individual skills, and unlocks append before level 1", () => {
    const data = emptyFgoAccount("KR").data;
    const owned = newOwnedServant(100100);
    owned.current.ascension = 1; owned.target.ascension = 3;
    owned.current.skills = [1, 8, 10]; owned.target.skills = [2, 10, 10];
    owned.target.appendSkills = [1, 2, 0, 0, 10];
    data.servants = [owned];
    const plan = calculateFgoPlan(data, [detail()]);
    // Ascension 1+2: 10. Skill keys 1,8,9: 18. Append keys 1 and1..9: 92.
    expect(plan.materials.find((need) => need.item.id === item.id)?.required).toBe(120);
    expect(plan.materials.find((need) => need.item.id === coin.id)?.required).toBe(360);
    expect(plan.qp).toBe(500 + 1800 + 9200);
    expect(plan.incompleteIds).toEqual([]);
  });

  it("deducts shared inventory and QP once after aggregating servants", () => {
    const data = emptyFgoAccount("KR").data;
    data.servants = [100100, 100200].map((id) => { const owned = newOwnedServant(id); owned.target.ascension = 1; return owned; });
    data.inventory[String(item.id)] = 3; data.qp = 150;
    const plan = calculateFgoPlan(data, [detail(100100), detail(100200)]);
    expect(plan.materials).toEqual([{ item, required: 4, owned: 3, missing: 1 }]);
    expect(plan).toMatchObject({ qp: 200, missingQp: 50, ownedQp: 150 });
    data.inventory[String(item.id)] = 100; data.qp = 1000;
    expect(calculateFgoPlan(data, [detail(100100), detail(100200)])).toMatchObject({ materials: [{ missing: 0 }], missingQp: 0 });
  });

  it("marks missing details, costs, and unsupported append slots incomplete", () => {
    const data = emptyFgoAccount("KR").data;
    const owned = newOwnedServant(100100); owned.target.skills[0] = 2; owned.target.appendSkills[4] = 1;
    data.servants = [owned, newOwnedServant(100200)];
    const incomplete = detail(); delete incomplete.skillMaterials["1"]; delete incomplete.appendUnlockMaterials?.["4"];
    expect(calculateFgoPlan(data, [incomplete]).incompleteIds).toEqual([100100, 100200]);
  });

  it("does not silently consider downgraded or malformed targets complete", () => {
    const data = emptyFgoAccount("KR").data;
    const owned = newOwnedServant(100100); owned.current.skills[0] = 5; owned.target.skills[0] = 3;
    data.servants = [owned];
    expect(calculateFgoPlan(data, [detail()]).incompleteIds).toEqual([100100]);
  });
});

describe("recommendFgoQuests", () => {
  const need: FgoMaterialNeed = { item, required: 10, owned: 0, missing: 10 };
  const farm: FgoFarmData = { region: "KR", sourceRegion: "JP", fetchedAt: "", notice: "", quests: Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: `quest ${i}`, location: "후유키", ap: 20, runs: 1000, drops: { [item.id]: (i + 1) / 10 }, sourceUrl: "https://example.com" })) };
  it("ranks by AP per expected item, caps to 5, and rounds needed runs up", () => {
    const result = recommendFgoQuests(need, farm);
    expect(result).toHaveLength(5);
    expect(result[0]).toMatchObject({ quest: { id: 8 }, rate: 0.8, expectedRuns: 13, expectedAp: 260 });
  });
  it("ignores invalid rates and absent samples, accepts multiple drops per run", () => {
    const quests = [0, -1, NaN, Infinity, 101, 1.5].map((rate, i) => ({ ...farm.quests[0], id: i, drops: { [item.id]: rate } }));
    expect(recommendFgoQuests(need, { ...farm, quests })).toMatchObject([{ rate: 1.5, expectedRuns: 7 }]);
    expect(recommendFgoQuests({ ...need, missing: 0 }, farm)).toEqual([]);
    expect(recommendFgoQuests(need, { ...farm, quests: [{ ...farm.quests[0], runs: 0 }] })).toEqual([]);
  });
});
