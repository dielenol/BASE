import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ARKNIGHTS_CATALOG } from "./catalog";

const catalog = ARKNIGHTS_CATALOG;

describe("checked-in KR Arknights catalog", () => {
  it("contains the available KR roster, real local artwork, and source revision metadata", () => {
    expect(catalog.server).toBe("KR");
    expect(catalog.operators.length).toBeGreaterThan(400);
    expect(new Set(catalog.operators.map((operator) => operator.id)).size).toBe(catalog.operators.length);
    expect(catalog.sources.find((source) => source.id === "game-data")?.revision).toMatch(/^[a-f\d]{40}$/);
    expect(Date.parse(catalog.fetchedAt)).toBeGreaterThanOrEqual(Date.parse(catalog.sourceUpdatedAt!));
    for (const image of [...catalog.operators.map((operator) => operator.avatar), ...catalog.items.map((item) => item.icon)]) {
      const png = readFileSync(path.join(process.cwd(), "public", image));
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    }
  });

  it("keeps all upgrade and recipe costs connected to known materials", () => {
    const itemIds = new Set(catalog.items.map((item) => item.id));
    const costs = catalog.operators.flatMap((operator) => [
      ...operator.phases.map((phase) => phase.promotionCost), ...operator.skillCosts,
      ...operator.skills.flatMap((skill) => skill.masteryCosts), ...operator.modules.flatMap((module) => module.costs),
    ]).concat(catalog.items.flatMap((item) => item.recipe ? [item.recipe] : []));
    for (const cost of costs) for (const [id, quantity] of Object.entries(cost)) {
      expect(itemIds.has(id), `missing cost resource ${id}`).toBe(true);
      expect(Number.isFinite(quantity) && quantity > 0, `invalid quantity ${id}`).toBe(true);
    }
    const exusiai = catalog.operators.find((operator) => operator.id === "char_103_angel")!;
    expect(exusiai.phases[1].promotionCost).toEqual({ "3241": 5, "30012": 12, "30052": 4, "4001": 30000 });
    expect(exusiai.phases[2].promotionCost["4001"]).toBe(180000);
    expect(exusiai.modules[0].costs[0]["4001"]).toBe(80000);
    expect(catalog.items.find((item) => item.id === "30014")?.recipe).toEqual({ "30013": 4 });
    expect(catalog.level.experience[0][0]).toBe(100);
    expect(catalog.level.lmd[0][0]).toBe(30);
  });

  it("uses KR recruitment tags and excludes limited-only operators from recruitment", () => {
    const recruitable = catalog.operators.filter((operator) => operator.recruitable);
    expect(recruitable.length).toBeGreaterThan(100);
    expect(recruitable.find((operator) => operator.id === "char_103_angel")?.tags).toContain("11");
    expect(recruitable.find((operator) => operator.id === "char_285_medic2")?.tags).toContain("28");
    expect(catalog.operators.find((operator) => operator.id === "char_1035_wisdel")?.recruitable).toBe(false);
    const tagIds = new Set(catalog.recruitmentTags.map((tag) => tag.id));
    for (const operator of catalog.operators) for (const tag of operator.tags) expect(tagIds.has(tag)).toBe(true);
  });

  it("retains observed sample counts and schedules without inventing an update timestamp", () => {
    expect(catalog.farming.stages.length).toBeGreaterThan(100);
    const itemIds = new Set(catalog.items.map((item) => item.id));
    for (const stage of catalog.farming.stages) {
      expect(stage.apCost).toBeGreaterThan(0);
      if (stage.endAt) expect(Date.parse(stage.endAt)).toBeGreaterThan(Date.parse(catalog.fetchedAt));
      for (const drop of stage.drops) {
        expect(itemIds.has(drop.itemId)).toBe(true);
        expect(drop.times).toBeGreaterThan(0);
        expect(drop.quantity).toBeGreaterThan(0);
      }
    }
    expect(catalog.sources.find((source) => source.id === "penguin")?.sourceUpdatedAt).toBeNull();
  });
});
