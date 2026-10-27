import { describe, expect, it } from "vitest";
import { ARKNIGHTS_CATALOG } from "./catalog";
import { ARKNIGHTS_REFERENCE, compareOperators, getOperatorRelease, getOperatorTier, getTierBand } from "./reference";

describe("Arknights public references", () => {
  it("uses the original site tier boundaries and protects low samples", () => {
    expect(getTierBand(9.4, 10)).toBe("OP");
    expect(getTierBand(9.39, 10)).toBe("S");
    expect(getTierBand(8.6, 10)).toBe("S");
    expect(getTierBand(8, 10)).toBe("1");
    expect(getTierBand(7, 10)).toBe("2");
    expect(getTierBand(6, 10)).toBe("3");
    expect(getTierBand(5, 10)).toBe("4");
    expect(getTierBand(4, 10)).toBe("5");
    expect(getTierBand(3.99, 10)).toBe("RIP");
    expect(getTierBand(10, 9)).toBe("UNVOTED");
    expect(getOperatorTier("not-in-reference").band).toBe("UNRATED");
  });
  it("contains public aggregate data with unique catalog identifiers and source provenance", () => {
    const ids = new Set(ARKNIGHTS_CATALOG.operators.map((operator) => operator.id));
    const ratings = ARKNIGHTS_REFERENCE.tier.operators;
    expect(ratings.length).toBeGreaterThan(100);
    expect(new Set(ratings.map((rating) => rating.id)).size).toBe(ratings.length);
    for (const rating of ratings) {
      expect(ids.has(rating.id)).toBe(true);
      expect(rating.average).toBeGreaterThanOrEqual(0);
      expect(rating.average).toBeLessThanOrEqual(ARKNIGHTS_REFERENCE.tier.season.scaleMax);
      expect(Object.keys(rating).sort()).toEqual(["average", "id", "playedCount"]);
    }
    for (const { date, source } of Object.values(ARKNIGHTS_REFERENCE.release.operators)) {
      if (date) {
        expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(ARKNIGHTS_REFERENCE.release.sources.some((entry) => entry.id === source)).toBe(true);
      }
    }
  });
  it("sorts actual CN releases in both directions with unknown dates last", () => {
    const operators = ARKNIGHTS_CATALOG.operators;
    const latest = [...operators].sort((a, b) => compareOperators(a, b, "release-desc"));
    const oldest = [...operators].sort((a, b) => compareOperators(a, b, "release-asc"));
    const known = latest.filter((operator) => getOperatorRelease(operator.id).date);
    expect(known.length).toBeGreaterThan(400);
    expect(known[0].id).not.toBe(operators[0].id);
    expect(getOperatorRelease(latest[0].id).date).toBe(known.map((operator) => getOperatorRelease(operator.id).date).sort().at(-1));
    expect(getOperatorRelease(oldest[0].id).date).toBe(known.map((operator) => getOperatorRelease(operator.id).date).sort()[0]);
    expect(getOperatorRelease(latest.at(-1)!.id).date).toBeNull();
    expect(getOperatorRelease(oldest.at(-1)!.id).date).toBeNull();
    expect(getOperatorRelease("char_1001_amiya2").date).toBeNull();
  });
});
