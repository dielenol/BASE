// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { limbusCatalog } from "../catalog";
import { validateLimbusCatalog } from "./validate";

describe("revision-pinned Limbus catalog", () => {
  it("ships the full observed release snapshot with stable game IDs", () => {
    expect(() => validateLimbusCatalog(limbusCatalog)).not.toThrow();
    expect([limbusCatalog.identities.length, limbusCatalog.egos.length, limbusCatalog.gifts.length, limbusCatalog.themePacks.length, limbusCatalog.choiceEvents.length]).toEqual([190, 116, 464, 121, 165]);
    expect(new Set(limbusCatalog.identities.map(i => i.sinnerId)).size).toBe(12);
    expect(limbusCatalog.metadata.updatedAt).toBe("2026-10-23T07:04:29Z");
  });

  it("has a real local WebP for every identity, E.G.O and gift", () => {
    for (const entry of [...limbusCatalog.identities, ...limbusCatalog.egos, ...limbusCatalog.gifts]) {
      const bytes = readFileSync(path.join(process.cwd(), "public", entry.image));
      expect(bytes.subarray(0, 4).toString(), entry.id).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString(), entry.id).toBe("WEBP");
      expect(bytes.length, entry.id).toBeGreaterThan(100);
    }
  });

  it("retains Korean names and current stage-four skill power", () => {
    const yiSang = limbusCatalog.identities.find(i => i.id === "10101")!;
    expect(yiSang.name).toBe("LCB 수감자");
    expect(yiSang.skills.find(s => s.id === "1010101")).toMatchObject({ name: "쳐내기", basePower: 4, coinPower: 7, coins: 1, sin: "gloom", uptie: 4, count: 3 });
    expect(limbusCatalog.egos.find(e => e.id === "20101")).toMatchObject({ name: "오감도", sanityCost: 10, resourceCost: { sloth: 3, wrath: 1 } });
    expect(limbusCatalog.gifts.find(g => g.id === "9001")?.name).toBe("지옥나비의 꿈");
  });

  it("keeps alternative-count recipes and EX rarity without inventing a numeric tier", () => {
    expect(limbusCatalog.gifts.find(g => g.id === "9083")?.recipes[0][0]).toEqual({ count: 2, options: ["9105", "9110", "9116", "9121", "9126", "9131", "9136"] });
    expect(limbusCatalog.gifts.find(g => g.id === "9799")).toMatchObject({ tier: 0, tierLabel: "EX" });
    const trainEvent = limbusCatalog.choiceEvents.find(e => e.id === "971027")!;
    expect(trainEvent.choices[0].result).toContain("기프트 획득:");
    expect(trainEvent.choices[0].result).toContain("실패:");
    expect(limbusCatalog.choiceEvents.find(e => e.id === "971065")?.choices.some(c => c.result.includes("선택 조건: 경고장 보유"))).toBe(true);
    expect(limbusCatalog.choiceEvents.find(e => e.id === "971012")?.choices.some(c => c.result.includes("· 보정 Blade Lineage +5"))).toBe(true);
  });

  it("preserves exact experience, dispense and fifth-threadspin costs", () => {
    expect(limbusCatalog.growth.xp.find(x => x.level === 65)).toEqual({ level: 65, required: 9792, cumulative: 300589 });
    expect(limbusCatalog.growth.uptie["000"].slice(0, 4)).toEqual([
      { thread: 0, shard: 400, spinchain: 0 }, { thread: 20, shard: 0, spinchain: 0 }, { thread: 80, shard: 0, spinchain: 0 }, { thread: 150, shard: 50, spinchain: 0 },
    ]);
    expect(limbusCatalog.growth.uptie.TETH[4].spinchain).toBe(150);
    expect(limbusCatalog.growth.threadLux.find(l => l.level === 60)).toMatchObject({ thread: 6, bonusThread: 12, skipThread: 18, modules: 2 });
  });

  it("retains every source stage and rejects partial or mislabeled stage snapshots", () => {
    expect(limbusCatalog.identities.every(identity => identity.stages?.map(stage => stage.stage).join(",") === "1,2,3,4")).toBe(true);
    expect(limbusCatalog.egos.filter(ego => ego.stages?.length === 5).map(ego => ego.id)).toEqual(["20102", "20205", "20304", "20402", "20405", "20902", "21003"]);
    const incomplete = structuredClone(limbusCatalog);
    incomplete.egos[0].stages!.pop();
    expect(() => validateLimbusCatalog(incomplete)).toThrow("incomplete stages");
    const mislabeled = structuredClone(limbusCatalog);
    mislabeled.identities[0].stages![0].skills[0].uptie = 4;
    expect(() => validateLimbusCatalog(mislabeled)).toThrow("unlabeled skill stage");
  });

  it("rejects corrupt XP, missing image links and broken recipes before replacing a snapshot", () => {
    const corrupt = structuredClone(limbusCatalog);
    corrupt.growth.xp[1].cumulative += 1;
    expect(() => validateLimbusCatalog(corrupt)).toThrow("inconsistent XP");
    const missingImage = structuredClone(limbusCatalog);
    missingImage.identities[0].image = "";
    expect(() => validateLimbusCatalog(missingImage)).toThrow("missing local image");
    const badRecipe = structuredClone(limbusCatalog);
    badRecipe.gifts[0].recipes = [["not-a-gift"]];
    expect(() => validateLimbusCatalog(badRecipe)).toThrow("unknown recipe ingredient");
  });
});
