import { describe, expect, it } from "vitest";

import { addLunacyDays, createLunacyPlan, forecastLunacy, lunacyPlanSchema, type LunacyEntry } from "@/modules/limbus/lunacy";
import { createEmptyLimbusWorkspace, limbusWorkspaceSchema } from "@/modules/limbus/workspace";

const entry = (overrides: Partial<LunacyEntry> = {}): LunacyEntry => ({ id: "weekly", name: "주간", kind: "income", amount: 750, frequency: "weekly", startDate: "2026-10-22", endDate: null, ...overrides });

describe("date-based Limbus lunacy plans", () => {
  it("anchors weekly recurrence before the window and includes both window boundaries", () => {
    const plan = { ...createLunacyPlan("2026-10-29", 1300), targetDate: "2026-11-05", targetDraws: 20, entries: [entry()] };
    const result = forecastLunacy(plan);
    expect(result.days.filter((day) => day.income)).toEqual([
      { date: "2026-10-29", income: 750, expense: 0, balance: 2050, entryIds: ["weekly"] },
      { date: "2026-11-05", income: 750, expense: 0, balance: 2800, entryIds: ["weekly"] },
    ]);
    expect(result).toMatchObject({ income: 1500, expense: 0, endingBalance: 2800, targetCost: 2600, targetShortage: 0, afterTargetBalance: 200, affordableDraws: 21 });
  });

  it("clips daily recurrence, preserves interim debt, and applies a one-time payment only once", () => {
    const plan = { ...createLunacyPlan("2026-10-29", 20), targetDate: "2026-11-02", targetDraws: 1, entries: [
      entry({ id: "expense", kind: "expense", amount: 26, frequency: "daily", endDate: "2026-10-30" }),
      entry({ id: "bonus", amount: 300, frequency: "once", startDate: "2026-11-01" }),
      entry({ id: "before", frequency: "once" }),
      entry({ id: "after", startDate: "2026-11-03" }),
    ] };
    const result = forecastLunacy(plan);
    expect(result.days.map((day) => day.balance)).toEqual([-6, -32, -32, 268, 268]);
    expect(result).toMatchObject({ expense: 52, income: 300, firstShortfall: "2026-10-29", afterTargetBalance: 138, affordableDraws: 2 });
  });

  it("uses calendar days through leap day and daylight-saving transitions", () => {
    expect(addLunacyDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addLunacyDays("2028-02-28", 2)).toBe("2028-03-01");
    const result = forecastLunacy({ ...createLunacyPlan("2026-03-07"), targetDate: "2026-03-10", targetDraws: 0, entries: [entry({ startDate: "2026-03-07", frequency: "daily", amount: 1 })] });
    expect(result.days.map((day) => day.date)).toEqual(["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"]);
    expect(result.income).toBe(4);
  });

  it("treats target draws as a separate reserve and never mutates the source balance or entries", () => {
    const plan = { ...createLunacyPlan("2026-10-23", 130), targetDate: "2026-10-23", targetDraws: 2, entries: [entry({ kind: "expense", frequency: "once", startDate: "2026-10-23", amount: 130 })] };
    const before = structuredClone(plan);
    expect(forecastLunacy(plan)).toMatchObject({ endingBalance: 0, targetCost: 260, targetShortage: 260, afterTargetBalance: -260, affordableDraws: 0, firstShortfall: null });
    expect(plan).toEqual(before);
  });

  it("rejects impossible dates, reversed/oversized windows, duplicate entries and invalid amounts", () => {
    const plan = createLunacyPlan("2026-10-23");
    for (const patch of [{ startDate: "2026-02-29" }, { startDate: "2026-13-01" }, { targetDate: "2026-10-22" }, { targetDate: "2027-10-23" }, { targetDraws: 1.5 }, { startingBalance: Infinity }, { entries: [entry(), entry()] }, { entries: [entry({ endDate: "2026-10-21" })] }, { entries: [entry({ amount: -1 })] }]) {
      expect(lunacyPlanSchema.safeParse({ ...plan, ...patch }).success, JSON.stringify(patch)).toBe(false);
    }
    expect(lunacyPlanSchema.safeParse({ ...plan, targetDate: "2027-10-22" }).success).toBe(true);
  });

  it("loads old v1 workspaces without a plan and round-trips planned snapshots", () => {
    const state = createEmptyLimbusWorkspace();
    const legacy: Partial<typeof state> = { ...state };
    delete legacy.lunacyPlan;
    expect(limbusWorkspaceSchema.parse(legacy).lunacyPlan).toBeNull();
    state.lunacyPlan = { ...createLunacyPlan("2026-10-23", 2600), entries: [entry()] };
    expect(limbusWorkspaceSchema.parse(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
});
