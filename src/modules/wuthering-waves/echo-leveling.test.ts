import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { calculateEchoGrowth, ECHO_LEVELING, echoCumulativeExp, echoProgressLimit, estimateEchoRecycle, type EchoGrowthInput } from "./echo-leveling";

const base: EchoGrowthInput = { currentLevel: 0, targetLevel: 25, currentExp: 0, currentTuning: 0, targetTuning: 5, count: 1, owned: {} };
function growth(input: Partial<EchoGrowthInput> = {}) {
  const result = calculateEchoGrowth({ ...base, ...input });
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.value;
}

describe("5성 에코 육성 계산", () => {
  it("ships every material icon with matching source provenance and PNG dimensions", () => {
    expect(ECHO_LEVELING.rarity).toBe(5);
    expect(ECHO_LEVELING.materials).toHaveLength(6);
    for (const material of ECHO_LEVELING.materials) {
      const image = readFileSync(path.join(process.cwd(), "public", material.icon));
      expect(createHash("sha256").update(image).digest("hex")).toBe(material.sha256);
      expect(image.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(image.readUInt32BE(16)).toBe(material.width);
      expect(image.readUInt32BE(20)).toBe(material.height);
      expect(material.source).toContain(ECHO_LEVELING.artRevision);
    }
  });
  it("matches the pinned five milestone totals and the complete cost", () => {
    expect([5, 10, 15, 20, 25].map(echoCumulativeExp)).toEqual([4400, 16500, 39600, 79100, 142600]);
    expect(growth().required).toEqual({ exp: 142600, tuners: 50, credits: 24260, levelingCredits: 14260, tuningCredits: 10000 });
    expect(growth().equivalents.find((item) => item.id === "36000004")).toMatchObject({ required: 29, deficit: 29 });
    expect(growth().equivalents.find((item) => item.id === "36000003")).toMatchObject({ required: 72 });
  });

  it("subtracts level progress and paid tunes, then multiplies the batch before ownership", () => {
    const result = growth({ currentLevel: 10, targetLevel: 15, currentExp: 100, currentTuning: 1, targetTuning: 3, count: 2, owned: { "36000004": 6, "36000003": 5, "36000002": 1, "36000001": 2, "36000014": 12, "2": 5000 } });
    expect(result.required).toEqual({ exp: 46000, tuners: 40, credits: 12600, levelingCredits: 4600, tuningCredits: 8000 });
    expect(result.ownedExp).toBe(42000);
    expect(result.deficit).toEqual({ exp: 4000, tuners: 28, credits: 7600 });
    expect(result.equivalents.find((item) => item.id === "36000004")).toMatchObject({ required: 10, deficit: 1 });
  });

  it("supports skipped tuning, tuning at an unchanged level, and no-op plans", () => {
    expect(growth({ targetLevel: 5, targetTuning: 0 }).required).toMatchObject({ exp: 4400, tuners: 0, credits: 440 });
    expect(growth({ currentLevel: 10, targetLevel: 10, currentExp: 200, currentTuning: 1, targetTuning: 2 }).required).toMatchObject({ exp: 0, tuners: 10, credits: 2000 });
    expect(growth({ currentLevel: 25, currentTuning: 5 }).required).toMatchObject({ exp: 0, tuners: 0, credits: 0 });
    expect(growth({ owned: { "36000004": 100, "36000014": 100, "2": 100000 } }).deficit).toEqual({ exp: 0, tuners: 0, credits: 0 });
  });

  it.each<Partial<EchoGrowthInput>>([
    { currentLevel: -1 }, { targetLevel: 26 }, { targetLevel: 4.5 }, { currentLevel: 20, targetLevel: 10 },
    { currentTuning: 1 }, { targetLevel: 4, targetTuning: 1 }, { currentLevel: 10, currentTuning: 2, targetTuning: 1 },
    { currentExp: 400 }, { currentExp: -1 }, { currentLevel: 25, currentExp: 1 },
    { count: 0 }, { count: 1000 }, { count: 1.5 }, { count: Number.NaN },
    { owned: { "36000004": -1 } }, { owned: { "36000014": Number.POSITIVE_INFINITY } }, { owned: { "2": 0.5 } },
  ])("rejects invalid or impossible states without returning free costs: %j", (input) => {
    const result = calculateEchoGrowth({ ...base, ...input });
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("value");
  });

  it("bounds integer arithmetic and supports every per-level transition", () => {
    for (let level = 0; level < 25; level++) {
      expect(growth({ currentLevel: level, targetLevel: level + 1, targetTuning: 0 }).required.exp).toBe(ECHO_LEVELING.perLevelExp[level + 1]);
      expect(echoProgressLimit(level)).toBe(ECHO_LEVELING.perLevelExp[level + 1] - 1);
    }
    expect(echoProgressLimit(25)).toBe(0);
    expect(() => echoCumulativeExp(25.5)).toThrow(RangeError);
    expect(Number.isSafeInteger(growth({ count: 999, owned: { "36000004": 999999999 } }).ownedExp)).toBe(true);
  });
});

describe("independent echo recycle estimate", () => {
  it("rounds each echo to tube units and refunds only paid tunes", () => {
    const result = estimateEchoRecycle({ level: 20, progressExp: 0, tuning: 2, count: 2 });
    expect(result).toEqual({ ok: true, value: { investedExp: 158200, theoreticalExp: 118650, tubeExpEstimate: 118000, roundingLoss: 650, tuners: 12 } });
  });
  it("includes known residual EXP and never alters the caller's inventory", () => {
    const input = { ...base, owned: { "36000004": 2 } };
    const before = structuredClone(input);
    expect(estimateEchoRecycle({ level: 10, progressExp: 100, tuning: 0, count: 1 })).toEqual({ ok: true, value: { investedExp: 16600, theoreticalExp: 12450, tubeExpEstimate: 12000, roundingLoss: 450, tuners: 0 } });
    expect(input).toEqual(before);
    expect(calculateEchoGrowth(input)).toEqual(calculateEchoGrowth(before));
  });
  it.each([{ level: 0, progressExp: 0, tuning: 1, count: 1 }, { level: 25, progressExp: 1, tuning: 5, count: 1 }, { level: 5, progressExp: 0, tuning: 1, count: 0 }])("rejects impossible recovery input %j", (input) => {
    expect(estimateEchoRecycle(input).ok).toBe(false);
  });
});
