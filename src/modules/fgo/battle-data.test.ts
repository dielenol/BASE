import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./atlas", () => ({ fetchJson: vi.fn() }));
import { fetchJson } from "./atlas";
import { getFgoBattle, normalizeFgoBattle, parseFgoBattleQuery } from "./battle-data";
function raw() { return { id: 100100, name: "アルトリア", type: "normal", className: "saber", attribute: "earth", atkGrowth: [1734, 1838], noblePhantasms: [{ id: 100101, name: "Excalibur", card: "2", npDistribution: [100], npGain: { np: [86, 86, 86, 86, 86] }, functions: [{ funcType: "damageNp", funcTargetType: "enemyAll", ...Object.fromEntries(["svals", "svals2", "svals3", "svals4", "svals5"].map((key) => [key, [{ Value: 3000 }, { Value: 4000 }, { Value: 4500 }, { Value: 4750 }, { Value: 5000 }]])) }, { funcType: "gainNp", funcTargetType: "self", svals: [{ Value: 2000 }] }] }] }; }
beforeEach(() => vi.resetAllMocks());
describe("FGO battle external boundary", () => {
  it("keeps actual growth and NP levels/OC rows, labels nonautomatic effects", () => {
    const data = normalizeFgoBattle("JP", raw(), { id: 9400010, name: "CE", type: "servantEquip", atkGrowth: [100, 120] });
    expect(data.servant.atkGrowth).toEqual([1734, 1838]); expect(data.equip?.atkGrowth).toEqual([100, 120]);
    expect(data.servant.noblePhantasms[0]).toMatchObject({ supported: true, card: "buster", target: "all", distribution: [100], npGain: [86, 86, 86, 86, 86] });
    expect(data.servant.noblePhantasms[0].multipliers[0]).toEqual([3, 4, 4.5, 4.75, 5]); expect(data.servant.noblePhantasms[0].warnings[0]).toContain("gainNp");
  });
  it("marks special NPs unsupported instead of silently applying ordinary formula", () => {
    const special = raw(); special.noblePhantasms[0].functions[0].funcType = "damageNpIndividualSum";
    expect(normalizeFgoBattle("KR", special).servant.noblePhantasms[0].supported).toBe(false);
    const invalid = raw(); invalid.noblePhantasms[0].npDistribution = [1, 1];
    expect(normalizeFgoBattle("KR", invalid).servant.noblePhantasms[0].supported).toBe(false);
    const chanceDamage = raw();
    Object.assign(chanceDamage.noblePhantasms[0].functions[0], { svals: Array(5).fill({ Value: 3000, Rate: 500 }) });
    expect(normalizeFgoBattle("JP", chanceDamage).servant.noblePhantasms[0].supported).toBe(false);
  });
  it("extracts trait correction independently from damage and rejects absent correction", () => {
    const special = raw();
    const damage = special.noblePhantasms[0].functions[0]; damage.funcType = "damageNpIndividual";
    for (const key of ["svals", "svals2", "svals3", "svals4", "svals5"]) Object.assign(damage, { [key]: [3000, 4000, 4500, 4750, 5000].map((Value) => ({ Value, Target: 2019, Correction: 1500 })) });
    expect(normalizeFgoBattle("JP", special).servant.noblePhantasms[0]).toMatchObject({ supported: true, specialDamage: { trait: 2019, multipliers: Array.from({ length: 5 }, () => [1.5, 1.5, 1.5, 1.5, 1.5]) } });
    const absent = raw(); absent.noblePhantasms[0].functions[0].funcType = "damageNpIndividual";
    expect(normalizeFgoBattle("JP", absent).servant.noblePhantasms[0].supported).toBe(false);
  });
  it("reads instant-death OC/NP rates and effect order without treating it as a manual buff", () => {
    for (const timing of ["before", "after"] as const) {
      const source = raw();
      const death = { funcType: "instantDeath", funcTargetType: "enemyAll", ...Object.fromEntries(["svals", "svals2", "svals3", "svals4", "svals5"].map((key, oc) => [key, Array(5).fill({ Rate: 500 + oc * 125 })])) };
      source.noblePhantasms[0].functions.splice(timing === "before" ? 0 : 1, 0, death);
      const result = normalizeFgoBattle("JP", source).servant.noblePhantasms[0];
      expect(result).toMatchObject({ supported: true, instantDeath: { timing, ignoresDeathRate: false } });
      expect(result.instantDeath?.rates[4]).toEqual([100, 100, 100, 100, 100]);
      expect(result.warnings.some((warning) => warning.includes("자동 적용하지 않는 보구 효과: instantDeath"))).toBe(false);
      death.funcType = "forceInstantDeath";
      expect(normalizeFgoBattle("JP", source).servant.noblePhantasms[0].supported).toBe(false);
    }
  });
  it("rejects malformed, oversized upstream arrays and invalid entity type", () => {
    expect(() => normalizeFgoBattle("JP", { ...raw(), atkGrowth: Array(121).fill(1) })).toThrow(/전투 데이터/);
    expect(() => normalizeFgoBattle("JP", { ...raw(), type: "enemy" })).toThrow(/전투 데이터/);
    expect(() => normalizeFgoBattle("JP", raw(), { id: 1, name: "not ce", type: "normal", atkGrowth: [1] })).toThrow();
  });
  it("validates identifiers and uses fixed bounded URLs with matching response identity", async () => {
    expect(() => parseFgoBattleQuery(new URLSearchParams("region=KR&servantId=https://evil.test"))).toThrow();
    expect(() => parseFgoBattleQuery(new URLSearchParams("region=NA&servantId=100100"))).toThrow();
    vi.mocked(fetchJson).mockResolvedValue(raw());
    await getFgoBattle("JP", 100100);
    expect(fetchJson).toHaveBeenCalledExactlyOnceWith("https://api.atlasacademy.io/nice/JP/servant/100100", 8000000);
    await expect(getFgoBattle("JP", 100200)).rejects.toThrow(/전투 데이터/);
  });
});
