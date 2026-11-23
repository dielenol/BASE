import { describe, expect, it } from "vitest";

import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";
import { createScenarioBaseline } from "@/modules/ledger/scenarios";
import { scenarioBaselineSchema, scenarioSaveSchema, validateScenarioOverrides } from "@/modules/ledger/scenario-schemas";

const entry: LedgerEntry = { id: "rent", title: "월세", amount: 500_000, kind: "expense", cadence: "fixed", category: "공용 고정지출", date: "2026-01-01", repeat: "monthly", account: "계좌", settled: false };
const baseline = createScenarioBaseline({ ...EMPTY_LEDGER_STATE, entries: [entry] }, [], "2026-10-27", "2026-10-27T00:00:00.000Z");
const alternative = { id: "scenario-a", name: "절감안 A", overrides: [{ entryId: entry.id, amount: 400_000, effectiveDate: "2026-11-01" }] };
const input = { expectedRevision: null, expectedRevisionToken: null, scenarios: [alternative] };

describe("scenario input boundary", () => {
  it("accepts bounded alternatives and cancellation", () => {
    expect(scenarioSaveSchema.parse(input)).toEqual(input);
    expect(scenarioSaveSchema.parse({ ...input, scenarios: [{ ...alternative, overrides: [{ ...alternative.overrides[0], amount: null }] }] })).toBeTruthy();
    expect(() => validateScenarioOverrides(baseline, [alternative])).not.toThrow();
    expect(scenarioBaselineSchema.safeParse(baseline).success).toBe(true);
  });

  it("restores saved exclusions with a snapshot and rejects anything that is not a ledger occurrence", () => {
    const withExclusions = (cashflowExclusions: unknown) => ({ ...baseline, state: { ...baseline.state, cashflowExclusions } });
    const restored = scenarioBaselineSchema.parse(withExclusions(["ledger-rent-2026-11-01"]));

    expect(restored.state.cashflowExclusions).toEqual(["ledger-rent-2026-11-01"]);
    // Snapshots captured before exclusions existed carry no list at all.
    const legacyState: Partial<typeof baseline.state> = { ...baseline.state };
    delete legacyState.cashflowExclusions;
    expect(scenarioBaselineSchema.safeParse({ ...baseline, state: legacyState }).success).toBe(true);
    expect(scenarioBaselineSchema.safeParse(withExclusions(["available-plan"])).success).toBe(false);
    expect(scenarioBaselineSchema.safeParse(withExclusions("ledger-rent-2026-11-01")).success).toBe(false);
  });

  it.each([
    { ...input, baseline },
    { ...input, userId: "forged" },
    { ...input, expectedRevision: 0 },
    { ...input, expectedRevision: 1 },
    { ...input, expectedRevisionToken: "not-a-uuid" },
    { ...input, expectedBaselineToken: "invalid" },
    { ...input, scenarios: [alternative, alternative] },
    { ...input, scenarios: [{ ...alternative, id: "baseline" }] },
    { ...input, scenarios: [{ ...alternative, name: " " }] },
    { ...input, scenarios: [{ ...alternative, name: "x".repeat(61) }] },
    ...[-1, 0.5, 2_147_483_648, Infinity, NaN].map((amount) => ({ ...input, scenarios: [{ ...alternative, overrides: [{ ...alternative.overrides[0], amount }] }] })),
    { ...input, scenarios: [{ ...alternative, overrides: [alternative.overrides[0], alternative.overrides[0]] }] },
    { ...input, scenarios: [{ ...alternative, overrides: [{ ...alternative.overrides[0], effectiveDate: "2026-02-30" }] }] },
  ])("rejects forged snapshots, duplicates and invalid bounds %#", (value) => {
    expect(scenarioSaveSchema.safeParse(value).success).toBe(false);
  });

  it("validates references and dates against the frozen baseline", () => {
    for (const override of [
      { ...alternative.overrides[0], entryId: "foreign" },
      { ...alternative.overrides[0], effectiveDate: "2026-10-26" },
      { ...alternative.overrides[0], effectiveDate: "2027-10-28" },
    ]) {
      expect(() => validateScenarioOverrides(baseline, [{ ...alternative, overrides: [override] }])).toThrow(expect.objectContaining({ status: 400, code: "INVALID_SCENARIO_OVERRIDE" }));
    }
    const ineligible = createScenarioBaseline({ ...EMPTY_LEDGER_STATE, entries: [{ ...entry, kind: "income" }] }, [], baseline.startDate);
    expect(() => validateScenarioOverrides(ineligible, [alternative])).toThrow();
  });

  it("rejects malformed financial snapshots in backup input", () => {
    expect(scenarioBaselineSchema.safeParse({ ...baseline, openingBalance: Infinity }).success).toBe(false);
    expect(scenarioBaselineSchema.safeParse({ ...baseline, endDate: "2026-10-28" }).success).toBe(false);
    expect(scenarioBaselineSchema.safeParse({ ...baseline, endDate: "2030-10-26" }).success).toBe(false);
    expect(scenarioBaselineSchema.safeParse(createScenarioBaseline(EMPTY_LEDGER_STATE, [], "2024-02-29")).success).toBe(true);
    expect(scenarioBaselineSchema.safeParse({ ...baseline, state: { ...baseline.state, entries: [{ ...entry, amount: -1 }] } }).success).toBe(false);
    expect(scenarioBaselineSchema.safeParse({ ...baseline, state: { ...baseline.state, entries: [entry, entry] } }).success).toBe(false);
  });
});
