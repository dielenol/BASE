import { describe, expect, it } from "vitest";

import { limbusCatalog } from "./catalog";
import { calculateBannerExtraction, createExtractionBanner, extractionTargetKey, type BannerExtractionInput, type ExtractionBanner, type ExtractionTarget } from "./extraction";

function banner(overrides: Partial<ExtractionBanner> = {}): ExtractionBanner {
  return {
    identities: [{ id: "id0", rarity: 1, featured: false }, { id: "id00", rarity: 2, featured: false }, { id: "target", rarity: 3, featured: true }, { id: "other-id", rarity: 3, featured: false }],
    egos: [{ id: "f1", featured: true }, { id: "f2", featured: true }, { id: "o1", featured: false }],
    rates: { ego: 0.2, identity3: 0.1, identity2: 0.2, identity1: 0.5, other: 0 },
    depletedRates: { ego: 0, identity3: 0.2, identity2: 0.3, identity1: 0.5, other: 0 },
    featuredShare: 0.5, guaranteeTenth: true, ideality: true,
    exchangeTargetKeys: ["identity:target", "ego:f1"],
    ...overrides,
  };
}

function input(overrides: Partial<BannerExtractionInput> = {}): BannerExtractionInput {
  return { banner: banner(), target: { kind: "identity", id: "target" }, ownedEgoIds: [], draws: 2, mode: "single", initialIdeality: 0, useExchange: false, lunacy: 130, ...overrides };
}

function result(overrides: Partial<BannerExtractionInput> = {}) {
  const calculated = calculateBannerExtraction(input(overrides));
  if (!calculated.valid) throw new Error(calculated.errors.join(" "));
  return calculated;
}

// Independent enumeration keeps each E.G.O identity, rather than the aggregate DP counts.
function bruteForce(config: BannerExtractionInput): number {
  const { banner, target } = config;
  const owned = new Set(config.ownedEgoIds);
  if (target.kind === "ego" && owned.has(target.id)) return 1;
  function enumerate(remaining: string[], draw: number): number {
    if (draw > config.draws) return 0;
    const base = remaining.length ? banner.rates : banner.depletedRates;
    const rates = { ...base };
    if (config.mode === "deca" && banner.guaranteeTenth && draw % 10 === 0) { rates.identity2 += rates.identity1; rates.identity1 = 0; }
    const egoEntries = banner.egos.filter((entry) => remaining.includes(entry.id));
    const featuredEgos = egoEntries.filter((entry) => entry.featured);
    const otherEgos = egoEntries.filter((entry) => !entry.featured);
    function perItem(featured: boolean, featuredCount: number, otherCount: number, bucket: number) {
      const count = featured ? featuredCount : otherCount;
      if (!count) return 0;
      return featuredCount && otherCount ? bucket * (featured ? banner.featuredShare : 1 - banner.featuredShare) / count : bucket / count;
    }
    let success = 0;
    let identitySuccess = 0;
    if (target.kind === "identity") {
      const entry = banner.identities.find((entry) => entry.id === target.id)!;
      const group = banner.identities.filter((other) => other.rarity === entry.rarity);
      const featured = group.filter((other) => other.featured).length;
      identitySuccess = perItem(entry.featured, featured, group.length - featured, entry.rarity === 3 ? rates.identity3 : entry.rarity === 2 ? rates.identity2 : rates.identity1);
      success += identitySuccess;
    }
    success += (1 - rates.ego - identitySuccess) * enumerate(remaining, draw + 1);
    for (const entry of egoEntries) {
      const probability = perItem(entry.featured, featuredEgos.length, otherEgos.length, rates.ego);
      success += probability * (target.kind === "ego" && entry.id === target.id ? 1 : enumerate(remaining.filter((id) => id !== entry.id), draw + 1));
    }
    return success;
  }
  return enumerate(banner.egos.filter((entry) => !owned.has(entry.id)).map((entry) => entry.id), 1);
}

describe("banner-aware extraction", () => {
  it("matches individual-outcome enumeration for tiny pools and both target types", () => {
    const targets: ExtractionTarget[] = [{ kind: "identity", id: "target" }, { kind: "identity", id: "id00" }, { kind: "ego", id: "f1" }, { kind: "ego", id: "o1" }];
    for (const target of targets) for (const ownedEgoIds of [[], ["f2"], ["o1", "f2"]]) for (const draws of [0, 1, 3, 5]) {
      const config = input({ target, ownedEgoIds, draws });
      expect(result({ target, ownedEgoIds, draws }).successProbability).toBeCloseTo(bruteForce(config), 12);
    }
  });

  it("redistributes a depleted E.G.O featured/off-banner group to the remaining group", () => {
    const target: ExtractionTarget = { kind: "ego", id: "f1" };
    expect(result({ target, draws: 1 }).initialTargetRate).toBeCloseTo(0.05);
    expect(result({ target, draws: 1, ownedEgoIds: ["f2"] }).initialTargetRate).toBeCloseTo(0.1);
    expect(result({ target, draws: 1, ownedEgoIds: ["f2", "o1"] }).initialTargetRate).toBeCloseTo(0.2);
    const oneOther = result({ target, draws: 2, ownedEgoIds: ["f2"] });
    // Pull 1: target .1; pull 2 after miss .8*.1 + other .1*.2.
    expect(oneOther.successProbability).toBeCloseTo(0.2);
    expect(oneOther.successProbability).toBeGreaterThan(1 - 0.9 ** 2);
  });

  it("changes identity rates after E.G.O exhaustion inside the draw sequence", () => {
    const config = banner({ egos: [{ id: "o1", featured: false }] });
    const calculated = result({ banner: config, draws: 2 });
    // First target .05; after an E.G.O (.2), next target .1; other misses (.75), next target .05.
    expect(calculated.directProbability).toBeCloseTo(0.05 + 0.2 * 0.1 + 0.75 * 0.05);
    expect(result({ banner: config, ownedEgoIds: ["o1"], draws: 1 }).initialTargetRate).toBeCloseTo(0.1);
  });

  it("uses the guaranteed tenth only for real 10-pulls, regardless of earlier rarity", () => {
    const noEgos = banner({ egos: [] });
    const target: ExtractionTarget = { kind: "identity", id: "id00" };
    const single = result({ banner: noEgos, target, draws: 10 });
    const deca = result({ banner: noEgos, target, draws: 10, mode: "deca" });
    expect(single.successProbability).toBeCloseTo(1 - 0.7 ** 10);
    expect(deca.successProbability).toBeCloseTo(1 - 0.7 ** 9 * 0.2);
    expect(deca.guaranteedTargetRate).toBeCloseTo(0.8);
    expect(result({ banner: noEgos, draws: 10, mode: "deca" }).successProbability).toBeCloseTo(result({ banner: noEgos, draws: 10 }).successProbability);
  });

  it("matches brute force when the final E.G.O can be acquired immediately before the tenth", () => {
    const config = input({ banner: banner({ egos: [{ id: "o1", featured: false }] }), target: { kind: "identity", id: "id00" }, draws: 10, mode: "deca" });
    expect(result(config).successProbability).toBeCloseTo(bruteForce(config), 12);
  });

  it("matches individual outcomes across repeated guarantees and featured-share boundaries", () => {
    const targets: ExtractionTarget[] = [{ kind: "identity", id: "id0" }, { kind: "identity", id: "id00" }, { kind: "ego", id: "f1" }, { kind: "ego", id: "o1" }];
    for (const target of targets) for (const featuredShare of [0, 0.5, 1]) for (const guaranteeTenth of [false, true]) {
      const config = input({
        banner: banner({ egos: [{ id: "f1", featured: true }, { id: "o1", featured: false }], featuredShare, guaranteeTenth }),
        target, draws: 20, mode: "deca",
      });
      expect(result(config).directProbability).toBeCloseTo(bruteForce(config), 12);
    }
  });

  it("accepts the E.G.O pool limit for zero and one draw and rejects the next entry", () => {
    const egos = Array.from({ length: 200 }, (_, index) => ({ id: `ego-${index}`, featured: index < 100 }));
    const config = banner({ egos });
    const target: ExtractionTarget = { kind: "ego", id: "ego-0" };
    expect(result({ banner: config, target, draws: 0 })).toMatchObject({ directProbability: 0, initialTargetRate: 0.001, remainingEgos: 200 });
    expect(result({ banner: config, target, draws: 1 }).directProbability).toBe(0.001);
    expect(calculateBannerExtraction(input({ banner: banner({ egos: [...egos, { id: "overflow", featured: false }] }), target })).valid).toBe(false);
  });

  it("counts an owned E.G.O as already acquired without assigning new draw/exchange probability", () => {
    const calculated = result({ target: { kind: "ego", id: "f1" }, ownedEgoIds: ["f1"], draws: 0, useExchange: true, initialIdeality: 200 });
    expect(calculated).toMatchObject({ alreadyOwned: true, successProbability: 1, directProbability: 0, exchangeProbability: 0, remainingEgos: 2 });
  });

  it("adds the optional 200-Ideality exchange only to the direct-miss mass", () => {
    const before = result({ draws: 10, mode: "deca", initialIdeality: 189, useExchange: true });
    expect(before.exchangeProbability).toBe(0);
    expect(before.successProbability).toBe(before.directProbability);
    const atThreshold = result({ draws: 10, mode: "deca", initialIdeality: 190, useExchange: true });
    expect(atThreshold.successProbability).toBe(1);
    expect(atThreshold.directProbability + atThreshold.exchangeProbability).toBeCloseTo(1);
    expect(atThreshold.exchangeAfterDraws).toBe(10);
    expect(atThreshold.idealityAfterDraws).toBe(200);
    const existing = result({ draws: 0, initialIdeality: 200, useExchange: true });
    expect(existing).toMatchObject({ successProbability: 1, directProbability: 0, exchangeProbability: 1, exchangeAfterDraws: 0 });
    expect(result({ draws: 200 }).exchangeProbability).toBe(0);
  });

  it("rejects a noneligible exchange, carried points on Standard, invalid totals, and partial ten-pulls", () => {
    const invalid = [
      input({ target: { kind: "identity", id: "other-id" }, useExchange: true }),
      input({ banner: banner({ ideality: false }), initialIdeality: 1 }),
      input({ banner: banner({ rates: { ego: 0.5, identity3: 0.5, identity2: 0.5, identity1: 0, other: 0 } }) }),
      input({ banner: banner({ depletedRates: { ego: 0.1, identity3: 0.1, identity2: 0.3, identity1: 0.5, other: 0 } }) }),
      input({ mode: "deca", draws: 11 }), input({ draws: 1001 }), input({ draws: NaN }), input({ lunacy: -1 }),
      input({ banner: banner({ featuredShare: Infinity }) }), input({ target: { kind: "ego", id: "missing" } }),
      input({ banner: banner({ identities: [] }) }),
      input({ banner: banner({ egos: [{ id: "same", featured: false }, { id: "same", featured: true }] }) }),
    ];
    for (const value of invalid) expect(calculateBannerExtraction(value).valid).toBe(false);
  });

  it("handles exact 0% and 100% without nonfinite results or invented pity", () => {
    const zero = banner({ egos: [], depletedRates: { ego: 0, identity3: 0, identity2: 0, identity1: 1, other: 0 } });
    expect(result({ banner: zero, draws: 1000 }).successProbability).toBe(0);
    const certain = banner({ egos: [], depletedRates: { ego: 0, identity3: 1, identity2: 0, identity1: 0, other: 0 }, featuredShare: 1 });
    expect(result({ banner: certain, draws: 0 }).successProbability).toBe(0);
    expect(result({ banner: certain, draws: 1 }).successProbability).toBe(1);
    expect(result({ banner: certain, draws: 1000 }).successProbability).toBe(1);
    expect(result({ banner: zero, draws: 200, useExchange: false }).successProbability).toBe(0);
  });

  it("prices ordinary paid/free Lunacy draws equally and rounds a deca budget down", () => {
    expect(result({ draws: 10, mode: "deca", lunacy: 1299 })).toMatchObject({ lunacyCost: 1300, lunacyShortage: 1, affordableDraws: 0 });
    expect(result({ draws: 10, lunacy: 1299 }).affordableDraws).toBe(9);
  });

  it("uses pinned eligibility rather than treating the entire collection as extractable", () => {
    const standard = createExtractionBanner(limbusCatalog, "standard");
    const walpurgis = createExtractionBanner(limbusCatalog, "walpurgis");
    expect(standard.egos).toHaveLength(30);
    expect(standard.egos.some((entry) => entry.id === "20101" || entry.id === "20102" || entry.id === "20109" || entry.id === "20209")).toBe(false);
    expect(standard.identities.some((entry) => entry.id === "10105" || entry.id === "10110" || entry.id === "10114")).toBe(false);
    expect(walpurgis.egos).toHaveLength(38);
    expect(walpurgis.egos.some((entry) => entry.id === "20109")).toBe(true);
    expect(walpurgis.egos.some((entry) => entry.id === "20209")).toBe(false);
    expect(walpurgis.rates.other).toBe(0.013);
    expect(standard.ideality).toBe(false);
    expect(extractionTargetKey({ kind: "ego", id: "20103" })).toBe("ego:20103");
    expect(calculateBannerExtraction(input({ banner: standard, target: { kind: "identity", id: "10103" } })).valid).toBe(true);
  });
});
