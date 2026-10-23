import { describe, expect, it } from "vitest";
import { limbusCatalog } from "./catalog";
import { compareStageSkills, egoStage, identityStage, resolveStageFields } from "./stages";

describe("source stage resolution", () => {
  it("inherits absent fields and replaces complete coin arrays in numeric stage order", () => {
    const fields = [{ uptie: 3, base: 4 }, { uptie: 1, base: 2, coins: ["old"], power: 7 }, { uptie: 4, coins: ["new", "extra"] }];
    expect(resolveStageFields(fields, 2)).toEqual({ uptie: 1, base: 2, coins: ["old"], power: 7 });
    expect(resolveStageFields(fields, 4)).toEqual({ uptie: 4, base: 4, coins: ["new", "extra"], power: 7 });
    expect(resolveStageFields([{ uptie: 3, base: 6 }], 2)).toBeUndefined();
    expect(resolveStageFields(fields, 0)).toBeUndefined();
    expect(resolveStageFields(fields, 1.5)).toBeUndefined();
  });

  it("uses actual locked skills, speeds and passive unlock stages", () => {
    const identity = limbusCatalog.identities.find(entry => entry.id === "10101")!;
    expect(identityStage(identity, 1)?.skills.some(skill => skill.id === "1010103")).toBe(false);
    expect(identityStage(identity, 3)?.skills.some(skill => skill.id === "1010103")).toBe(true);
    expect(identityStage(identity, 1)?.speed).toEqual([4, 6]);
    expect(identityStage(identity, 3)?.speed).toEqual([4, 8]);
    expect(identityStage(identity, 2)?.supportPassive).toBe("");
    expect(identityStage(identity, 3)?.supportPassive).not.toBe("");
    expect(identityStage(identity, 5)).toBeUndefined();
    expect(identityStage(identity, NaN)).toBeUndefined();
  });

  it("keeps actual fifth-threadspin powers, unbreakable coins and upgraded passive", () => {
    const ego = limbusCatalog.egos.find(entry => entry.id === "20102")!;
    const four = egoStage(ego, 4)!, five = egoStage(ego, 5)!;
    expect(four.awakeningSkills[0]).toMatchObject({ basePower: 12, coinPower: 8, attackWeight: 5 });
    expect(five.awakeningSkills[0]).toMatchObject({ basePower: 14, coinPower: 12, attackWeight: 5, effectsLocalization: "ko" });
    expect(five.awakeningSkills[0].description).toContain("최종 위력 +1");
    expect(egoStage(limbusCatalog.egos.find(entry => entry.id === "20205")!, 5)?.awakeningSkills[0]).toMatchObject({ effectsLocalization: "en" });
    expect(five.corrosionSkills[0].coinTypes).toContain("unbreakable");
    expect(five.passive).not.toBe(four.passive);
    expect(egoStage(ego, 1)?.passive).toBe("");
    expect(egoStage(ego, 2)?.passive).toBe(four.passive);
    expect(egoStage(ego, 6)).toBeUndefined();
    expect(egoStage(limbusCatalog.egos.find(entry => entry.id === "20101")!, 5)).toBeUndefined();
    expect(limbusCatalog.egos.filter(entry => entry.stages?.length === 5)).toHaveLength(7);
  });

  it("distinguishes an unchanged stage, changed effects, and newly unlocked skills", () => {
    const ego = limbusCatalog.egos.find(entry => entry.id === "20101")!;
    expect(compareStageSkills(egoStage(ego, 1)!.awakeningSkills, egoStage(ego, 2)!.awakeningSkills)[0].status).toBe("unchanged");
    expect(compareStageSkills(egoStage(ego, 3)!.awakeningSkills, egoStage(ego, 4)!.awakeningSkills)[0].status).toBe("changed");
    const identity = limbusCatalog.identities[0];
    expect(compareStageSkills(identityStage(identity, 2)!.skills, identityStage(identity, 3)!.skills).find(pair => pair.id === "1010103")?.status).toBe("unlocked");
    expect(compareStageSkills(identityStage(identity, 3)!.skills, identityStage(identity, 2)!.skills).find(pair => pair.id === "1010103")?.status).toBe("removed");
  });
});
