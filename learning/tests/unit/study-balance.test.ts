import { describe, expect, it } from "vitest";

import {
  buildStudyBalance,
  findLargestImbalance,
  STUDY_ACTIVITY_PLAN,
} from "@learning/lib/domain/study-balance";

describe("weekly study balance", () => {
  it("splits the default goal into the planned 4·3·6·2 hours", () => {
    const rows = buildStudyBalance(900, new Map());

    expect(rows.map((row) => [row.type, row.targetMinutes])).toEqual([
      ["theory", 240],
      ["practice", 180],
      ["project", 360],
      ["review", 120],
    ]);
    expect(rows.reduce((sum, row) => sum + row.targetMinutes, 0)).toBe(900);
  });

  it("keeps the same ratio when the personal goal changes", () => {
    const rows = buildStudyBalance(450, new Map());
    const planTotal = STUDY_ACTIVITY_PLAN.reduce(
      (sum, entry) => sum + entry.planHours,
      0,
    );

    for (const row of rows) {
      const planned = STUDY_ACTIVITY_PLAN.find(
        (entry) => entry.type === row.type,
      )!;
      expect(row.targetMinutes).toBe(
        Math.round((450 * planned.planHours) / planTotal),
      );
    }
  });

  it("reports actual minutes, percent and signed delta per activity", () => {
    const rows = buildStudyBalance(
      900,
      new Map([
        ["theory", 300],
        ["project", 100],
      ]),
    );
    const theory = rows.find((row) => row.type === "theory")!;
    const project = rows.find((row) => row.type === "project")!;
    const review = rows.find((row) => row.type === "review")!;

    expect(theory).toMatchObject({
      actualMinutes: 300,
      percent: 125,
      deltaMinutes: 60,
    });
    expect(project).toMatchObject({
      actualMinutes: 100,
      deltaMinutes: -260,
    });
    expect(review.actualMinutes).toBe(0);
  });

  it("does not divide by zero when the goal is zero or invalid", () => {
    for (const goal of [0, -100, Number.NaN]) {
      const rows = buildStudyBalance(goal, new Map([["theory", 30]]));
      expect(rows.every((row) => row.targetMinutes === 0)).toBe(true);
      expect(rows.every((row) => Number.isFinite(row.percent))).toBe(true);
    }
  });

  it("flags the largest shortfall, and only reports excess when nothing is short", () => {
    const short = buildStudyBalance(
      900,
      new Map([
        ["theory", 240],
        ["practice", 180],
        ["project", 100],
        ["review", 110],
      ]),
    );
    expect(findLargestImbalance(short)?.type).toBe("project");

    // 모두 목표를 채웠을 때만 초과분을 본다. project가 +160으로 가장 크다.
    const allMet = buildStudyBalance(
      900,
      new Map([
        ["theory", 300],
        ["practice", 180],
        ["project", 520],
        ["review", 120],
      ]),
    );
    const worst = findLargestImbalance(allMet)!;
    expect(worst.type).toBe("project");
    expect(worst.deltaMinutes).toBe(160);
  });
});
