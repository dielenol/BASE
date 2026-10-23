import { describe, expect, it } from "vitest";

import { countFgoIncomeOccurrences, fgoBasePullsToGuarantee, fgoPullCount, projectFgoSummons } from "./summon-planning";
import { fgoPlanDateSchema, fgoSummonPlanningSchema } from "./summon-schemas";
import { emptyFgoSummonPlanning, fgoDateKey, newFgoSummonTarget, type FgoSummonIncome, type FgoSummonPlanning, type FgoSummonTarget } from "./summon-types";

const uuid = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const target = (overrides: Partial<FgoSummonTarget> = {}): FgoSummonTarget => ({
  ...newFgoSummonTarget(uuid(1), "2026-11-01", "목표 서번트"), ...overrides,
});
const income = (overrides: Partial<FgoSummonIncome> = {}): FgoSummonIncome => ({
  id: uuid(10), title: "로그인 보상", date: "2026-10-24", frequency: "once", until: null,
  quartz: 0, tickets: 0, fragments: 0, ...overrides,
});
const planning = (overrides: Partial<FgoSummonPlanning> = {}): FgoSummonPlanning => ({
  ...emptyFgoSummonPlanning(), wallet: { asOfDate: "2026-10-23", quartz: 0, tickets: 0, fragments: 0 },
  ...overrides,
});
const projectOne = (goal: Partial<FgoSummonTarget>, wallet: Partial<FgoSummonPlanning["wallet"]> = {}) => projectFgoSummons(planning({
  wallet: { asOfDate: "2026-10-23", quartz: 0, tickets: 0, fragments: 0, ...wallet }, targets: [target(goal)],
})).targets[0];

describe("ordinary FGO summons and separate banner progress", () => {
  it("turns 900 quartz into 300 base summons plus 30 bonuses", () => {
    const result = projectOne({ quartz: 900, guarantee: true }, { quartz: 900 });
    expect(result).toMatchObject({ spent: { quartz: 900, tickets: 0 }, basePulls: 300, bonusPulls: 30, totalPulls: 330, requestedPulls: 330, guaranteeReached: true, pickupProbability: 1, drawsToGuarantee: 330, basePullsToGuarantee: 300 });
  });

  it("uses the ordinary probability when guarantee is not enabled", () => {
    const result = projectOne({ quartz: 900, guarantee: false, ratePercent: 0.8 }, { quartz: 900 });
    expect(result.pickupProbability).toBeCloseTo(1 - 0.992 ** 330, 12);
    expect(result.pickupProbability).toBeLessThan(1);
    expect(result).toMatchObject({ guaranteeReached: false, drawsToGuarantee: null, basePullsToGuarantee: null });
  });

  it("combines quartz and tickets into the same banner's 10+1 counter", () => {
    const result = projectOne({ quartz: 27, tickets: 1 }, { quartz: 27, tickets: 1 });
    expect(result).toMatchObject({ basePulls: 10, bonusPulls: 1, totalPulls: 11 });
  });

  it.each([
    [0, 0, 0], [9, 0, 9], [10, 0, 11], [20, 0, 22],
    [0, 9, 0], [1, 8, 1], [1, 9, 2], [11, 9, 13],
  ])("counts %i new base summons with bonus progress %i as %i actual summons", (base, bonus, expected) => {
    expect(fgoPullCount(base, bonus)).toBe(expected);
  });

  it("does not derive the bonus counter from the pity counter", () => {
    const noBonus = projectOne({ tickets: 1, bonusProgress: 0, pityProgress: 329, guarantee: true }, { tickets: 1 });
    const bonus = projectOne({ tickets: 1, bonusProgress: 9, pityProgress: 0, guarantee: true }, { tickets: 1 });
    expect(noBonus).toMatchObject({ basePulls: 1, bonusPulls: 0, totalPulls: 1, drawsToGuarantee: 1, guaranteeReached: true });
    expect(bonus).toMatchObject({ basePulls: 1, bonusPulls: 1, totalPulls: 2, drawsToGuarantee: 330, guaranteeReached: false });
  });

  it.each([
    [0, 0, 300], [0, 9, 300], [1, 0, 300], [1, 9, 299],
    [328, 0, 2], [328, 9, 1], [329, 0, 1], [329, 9, 1],
  ])("needs %i pity progress and %i bonus progress to leave %i paid base summons", (pity, bonus, expected) => {
    expect(fgoBasePullsToGuarantee(pity, bonus)).toBe(expected);
  });

  it("uses available summons rather than the requested budget to determine guarantee", () => {
    const result = projectOne({ quartz: 900, guarantee: true }, { quartz: 897 });
    expect(result).toMatchObject({ requestedPulls: 330, basePulls: 299, bonusPulls: 29, totalPulls: 328, guaranteeReached: false, shortfall: { quartz: 3, tickets: 0 } });
    expect(result.pickupProbability).toBeCloseTo(1 - 0.992 ** 328, 12);
  });

  it.each([
    [0, 0, false, 0], [100, 0, false, 0],
    [0, 1, false, 0], [100, 1, false, 1], [0.8, 0, true, 0],
  ])("keeps a %s%% rate and %i summons finite with guarantee %s", (ratePercent, tickets, guarantee, expected) => {
    const result = projectOne({ ratePercent, tickets, guarantee, pityProgress: 329 }, { tickets });
    expect(Number.isFinite(result.pickupProbability)).toBe(true);
    expect(result.pickupProbability).toBe(expected);
  });

  it("makes a valid guaranteed summon certain even when the ordinary rate is zero", () => {
    const result = projectOne({ tickets: 1, ratePercent: 0, guarantee: true, pityProgress: 329 }, { tickets: 1 });
    expect(result.pickupProbability).toBe(1);
    expect(result.guaranteeReached).toBe(true);
  });
});

describe("income dates and currency conservation", () => {
  it("includes rewards after the wallet baseline through the target, excluding baseline rewards", () => {
    const result = projectFgoSummons(planning({ income: [
      income({ id: uuid(10), date: "2026-10-23", quartz: 300 }),
      income({ id: uuid(11), date: "2026-10-24", quartz: 3 }),
      income({ id: uuid(12), date: "2026-11-01", tickets: 2 }),
      income({ id: uuid(13), date: "2026-11-02", quartz: 600 }),
    ], targets: [target({ quartz: 3, tickets: 2 })] })).targets[0];
    expect(result).toMatchObject({ income: { quartz: 3, tickets: 2, fragments: 0 }, spent: { quartz: 3, tickets: 2 }, totalPulls: 3, remaining: { quartz: 0, tickets: 0, fragments: 0 } });
  });

  it("exchanges every seven fragments and carries the remainder across goals", () => {
    const results = projectFgoSummons(planning({
      wallet: { asOfDate: "2026-10-23", quartz: 0, tickets: 0, fragments: 20 },
      income: [income({ date: "2026-10-25", fragments: 1 }), income({ id: uuid(11), date: "2026-10-26", fragments: 20 })],
      targets: [target({ id: uuid(1), date: "2026-10-25", quartz: 3 }), target({ id: uuid(2), date: "2026-10-26", quartz: 3 })],
    })).targets;
    expect(results[0]).toMatchObject({ available: { quartz: 3, fragments: 0 }, spent: { quartz: 3 }, totalPulls: 1 });
    expect(results[1]).toMatchObject({ available: { quartz: 2, fragments: 6 }, spent: { quartz: 0 }, totalPulls: 0, shortfall: { quartz: 1 }, remaining: { quartz: 2, fragments: 6 } });
  });

  it("spends by target date, then registration order, without reusing earlier resources", () => {
    const late = target({ id: uuid(1), title: "나중", date: "2026-11-02", quartz: 9, tickets: 1 });
    const firstSameDay = target({ id: uuid(2), title: "먼저 등록", quartz: 6, tickets: 1 });
    const secondSameDay = target({ id: uuid(3), title: "다음 등록", quartz: 9, tickets: 1 });
    const results = projectFgoSummons(planning({ wallet: { asOfDate: "2026-10-23", quartz: 10, tickets: 2, fragments: 0 }, targets: [late, firstSameDay, secondSameDay] })).targets;
    expect(results.map((entry) => entry.target.id)).toEqual([uuid(2), uuid(3), uuid(1)]);
    expect(results.map((entry) => entry.spent)).toEqual([{ quartz: 6, tickets: 1 }, { quartz: 3, tickets: 1 }, { quartz: 0, tickets: 0 }]);
    expect(results[2].remaining).toEqual({ quartz: 1, tickets: 0, fragments: 0 });
    expect(results[2].totalPulls).toBe(0);
  });

  it("preserves quartz that cannot buy another summon and spends only whole base summons", () => {
    const result = projectOne({ quartz: 8, tickets: 5 }, { quartz: 5, tickets: 2 });
    expect(result).toMatchObject({ requestedPulls: 7, spent: { quartz: 3, tickets: 2 }, shortfall: { quartz: 1, tickets: 3 }, basePulls: 3, totalPulls: 3, remaining: { quartz: 2, tickets: 0, fragments: 0 } });
    const zeroSpend = projectOne({ quartz: 2 }, { quartz: 11 });
    expect(zeroSpend).toMatchObject({ spent: { quartz: 0 }, totalPulls: 0, remaining: { quartz: 11 } });
  });

  it("applies new income once between consecutive goals and never borrows a future reward", () => {
    const results = projectFgoSummons(planning({ income: [income({ date: "2026-10-25", frequency: "weekly", quartz: 3 })], targets: [
      target({ id: uuid(1), date: "2026-10-24", quartz: 3 }),
      target({ id: uuid(2), date: "2026-10-25", quartz: 3 }),
      target({ id: uuid(3), date: "2026-10-25", quartz: 3 }),
      target({ id: uuid(4), date: "2026-11-01", quartz: 3 }),
    ] })).targets;
    expect(results.map((entry) => entry.income.quartz)).toEqual([0, 3, 0, 3]);
    expect(results.map((entry) => entry.totalPulls)).toEqual([0, 1, 0, 1]);
    expect(results[3].remaining.quartz).toBe(0);
  });

  it("ignores past goals without moving the baseline or consuming the wallet", () => {
    const results = projectFgoSummons(planning({ wallet: { asOfDate: "2026-10-23", quartz: 3, tickets: 1, fragments: 0 }, income: [income({ date: "2026-10-22", quartz: 300 })], targets: [
      target({ id: uuid(1), date: "2026-10-22", quartz: 300, tickets: 30, guarantee: true, pityProgress: 329 }),
      target({ id: uuid(2), date: "2026-10-23", quartz: 3, tickets: 1 }),
    ] })).targets;
    expect(results[0]).toMatchObject({ past: true, spent: { quartz: 0, tickets: 0 }, income: { quartz: 0 }, totalPulls: 0, pickupProbability: 0, guaranteeReached: false });
    expect(results[1]).toMatchObject({ past: false, available: { quartz: 3, tickets: 1 }, totalPulls: 2 });
  });

  it("defers all projection until the wallet baseline is set and leaves the saved plan unchanged", () => {
    const plan = planning({ wallet: { asOfDate: "", quartz: 900, tickets: 20, fragments: 7 }, targets: [target({ quartz: 900 })] });
    const before = structuredClone(plan);
    expect(projectFgoSummons(plan)).toMatchObject({ asOfDate: null, targets: [] });
    expect(plan).toEqual(before);
    plan.wallet.asOfDate = "2026-10-23";
    const ready = structuredClone(plan);
    projectFgoSummons(plan);
    expect(plan).toEqual(ready);
  });
});

describe("recurring income business dates", () => {
  it("counts weekly income from its chosen first date with inclusive until", () => {
    const entry = income({ date: "2026-10-23", frequency: "weekly", until: "2026-11-06" });
    expect(countFgoIncomeOccurrences(entry, "2026-10-23", "2026-11-06")).toBe(2);
    expect(countFgoIncomeOccurrences(entry, "2026-10-22", "2026-11-06")).toBe(3);
    expect(countFgoIncomeOccurrences(entry, "2026-10-23", "2026-12-01")).toBe(2);
    expect(countFgoIncomeOccurrences(entry, "2026-11-06", "2026-12-01")).toBe(0);
  });

  it.each([2027, 2028])("keeps a January 31 monthly anchor after February in %i", (year) => {
    const entry = income({ date: `${year}-01-31`, frequency: "monthly" });
    const februaryEnd = `${year}-02-${year === 2028 ? "29" : "28"}`;
    expect(countFgoIncomeOccurrences(entry, `${year}-01-30`, februaryEnd)).toBe(2);
    expect(countFgoIncomeOccurrences(entry, februaryEnd, `${year}-03-30`)).toBe(0);
    expect(countFgoIncomeOccurrences(entry, februaryEnd, `${year}-03-31`)).toBe(1);
  });

  it("includes a clamped February occurrence exactly on until, but excludes it one day earlier", () => {
    const entry = income({ date: "2028-01-31", frequency: "monthly", until: "2028-02-29" });
    expect(countFgoIncomeOccurrences(entry, "2028-01-31", "2028-12-31")).toBe(1);
    expect(countFgoIncomeOccurrences({ ...entry, until: "2028-02-28" }, "2028-01-31", "2028-12-31")).toBe(0);
  });

  it("uses monthly income dates across a year boundary and does not backfill before first date", () => {
    const entry = income({ date: "2026-12-31", frequency: "monthly" });
    expect(countFgoIncomeOccurrences(entry, "2026-01-01", "2026-12-30")).toBe(0);
    expect(countFgoIncomeOccurrences(entry, "2026-12-30", "2027-02-28")).toBe(3);
  });

  it("counts a one-time award only once even when its date equals until", () => {
    const entry = income({ date: "2026-10-24", until: "2026-10-24", frequency: "once" });
    expect(countFgoIncomeOccurrences(entry, "2026-10-23", "2027-01-01")).toBe(1);
    expect(countFgoIncomeOccurrences(entry, "2026-10-24", "2027-01-01")).toBe(0);
  });
});

describe("saved planning boundaries", () => {
  it("accepts independent minimum and maximum bonus/pity progress", () => {
    for (const [bonusProgress, pityProgress] of [[0, 329], [9, 0], [9, 329]]) {
      expect(fgoSummonPlanningSchema.safeParse(planning({ targets: [target({ bonusProgress, pityProgress })] })).success).toBe(true);
    }
  });

  it.each([
    { bonusProgress: -1 }, { bonusProgress: 10 }, { bonusProgress: 0.5 },
    { pityProgress: -1 }, { pityProgress: 330 }, { pityProgress: 329.5 },
    { ratePercent: -0.1 }, { ratePercent: 100.1 }, { ratePercent: NaN },
    { quartz: -1 }, { tickets: 0.5 },
  ])("rejects invalid target inputs %j", (overrides) => {
    expect(fgoSummonPlanningSchema.safeParse(planning({ targets: [target(overrides)] })).success).toBe(false);
  });

  it.each(["2026-02-29", "2028-02-30", "2026-04-31", "2026-00-01", "2026-13-01", "2026-1-01", "1999-12-31", "2101-01-01"])("rejects invalid calendar dates %s", (date) => {
    expect(fgoPlanDateSchema.safeParse(date).success).toBe(false);
  });

  it("accepts leap days, blank baseline, and valid supported-year boundaries", () => {
    for (const date of ["2000-01-01", "2028-02-29", "2100-12-31"]) expect(fgoPlanDateSchema.safeParse(date).success).toBe(true);
    expect(fgoSummonPlanningSchema.safeParse(emptyFgoSummonPlanning()).success).toBe(true);
  });

  it("rejects inverted recurring dates, duplicate IDs, and unsupported paid-daily inputs", () => {
    expect(fgoSummonPlanningSchema.safeParse(planning({ income: [income({ until: "2026-10-23" })] })).success).toBe(false);
    expect(fgoSummonPlanningSchema.safeParse(planning({ targets: [target(), target()] })).success).toBe(false);
    expect(fgoSummonPlanningSchema.safeParse(planning({ targets: [{ ...target(), paidDaily: 1 } as FgoSummonTarget] })).success).toBe(false);
  });

  it("uses UTC+9 for the wallet date immediately around local midnight", () => {
    expect(fgoDateKey("2026-10-23T14:59:59.999Z")).toBe("2026-10-23");
    expect(fgoDateKey("2026-10-23T15:00:00.000Z")).toBe("2026-10-24");
    expect(fgoDateKey(new Date("2026-12-31T15:00:00.000Z"))).toBe("2027-01-01");
  });
});
