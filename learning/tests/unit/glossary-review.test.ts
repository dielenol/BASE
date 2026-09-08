import { describe, expect, it } from "vitest";

import {
  GLOSSARY_MAX_REVIEW_STAGE,
  GLOSSARY_REVIEW_INTERVAL_DAYS,
  nextGlossaryReview,
  selectGlossaryQueue,
  summarizeGlossaryReviews,
} from "@learning/lib/glossary/review";

const NOW = new Date("2026-03-01T00:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

function daysBetween(later: Date, earlier: Date) {
  return Math.round((later.getTime() - earlier.getTime()) / DAY_MS);
}

describe("glossary recall scheduling", () => {
  it("advances one stage per successful recall and stops at the longest interval", () => {
    let stage = 0;
    const seen: number[] = [];

    for (let round = 0; round < 8; round += 1) {
      const next = nextGlossaryReview("recalled", stage, NOW);
      seen.push(daysBetween(next.reviewDueAt, NOW));
      stage = next.reviewStage;
    }

    expect(seen.slice(0, 4)).toEqual([3, 7, 14, 30]);
    expect(stage).toBe(GLOSSARY_MAX_REVIEW_STAGE);
    expect(seen.at(-1)).toBe(
      GLOSSARY_REVIEW_INTERVAL_DAYS[GLOSSARY_MAX_REVIEW_STAGE],
    );
  });

  it("sends a failed recall back to tomorrow regardless of previous stage", () => {
    const next = nextGlossaryReview("again", GLOSSARY_MAX_REVIEW_STAGE, NOW);

    expect(next.reviewStage).toBe(0);
    expect(daysBetween(next.reviewDueAt, NOW)).toBe(1);
  });

  it("clamps stored stages that fall outside the interval table", () => {
    expect(nextGlossaryReview("recalled", -5, NOW).reviewStage).toBe(1);
    expect(nextGlossaryReview("recalled", 99, NOW).reviewStage).toBe(
      GLOSSARY_MAX_REVIEW_STAGE,
    );
    expect(nextGlossaryReview("recalled", Number.NaN, NOW).reviewStage).toBe(1);
  });
});

describe("glossary recall queue", () => {
  const termIds = ["dns", "cache", "closure", "promise"];

  it("puts due terms before unseen terms and never queues future ones", () => {
    const queue = selectGlossaryQueue(
      termIds,
      [
        {
          termId: "cache",
          reviewStage: 1,
          reviewDueAt: new Date(NOW.getTime() - DAY_MS),
        },
        {
          termId: "dns",
          reviewStage: 3,
          reviewDueAt: new Date(NOW.getTime() + DAY_MS),
        },
      ],
      10,
      NOW,
    );

    expect(queue[0]).toBe("cache");
    expect(queue).not.toContain("dns");
    expect(queue).toEqual(["cache", "closure", "promise"]);
  });

  it("treats a term due exactly now as due", () => {
    const queue = selectGlossaryQueue(
      ["dns"],
      [{ termId: "dns", reviewStage: 2, reviewDueAt: NOW }],
      10,
      NOW,
    );

    expect(queue).toEqual(["dns"]);
  });

  it("respects the requested limit", () => {
    expect(selectGlossaryQueue(termIds, [], 2, NOW)).toHaveLength(2);
    expect(selectGlossaryQueue(termIds, [], 0, NOW)).toHaveLength(0);
  });
});

describe("glossary review summary", () => {
  it("counts due, unseen and longest-interval terms separately", () => {
    const summary = summarizeGlossaryReviews(
      10,
      [
        {
          termId: "a",
          reviewStage: GLOSSARY_MAX_REVIEW_STAGE,
          reviewDueAt: new Date(NOW.getTime() + DAY_MS),
        },
        {
          termId: "b",
          reviewStage: 0,
          reviewDueAt: new Date(NOW.getTime() - DAY_MS),
        },
      ],
      NOW,
    );

    expect(summary).toEqual({
      totalTerms: 10,
      startedCount: 2,
      unseenCount: 8,
      dueCount: 1,
      masteredCount: 1,
    });
  });

  it("never reports a negative unseen count", () => {
    const summary = summarizeGlossaryReviews(
      1,
      [
        { termId: "a", reviewStage: 1, reviewDueAt: NOW },
        { termId: "b", reviewStage: 1, reviewDueAt: NOW },
      ],
      NOW,
    );

    expect(summary.unseenCount).toBe(0);
  });
});
