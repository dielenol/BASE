import { describe, expect, it } from "vitest";

import { validateScenarioBackup } from "@/modules/backups/scenarios";
import { EMPTY_LEDGER_STATE } from "@/modules/ledger/domain";
import { createDefaultScenarios, createScenarioBaseline } from "@/modules/ledger/scenarios";

function workspace() {
  const baseline = createScenarioBaseline({ ...structuredClone(EMPTY_LEDGER_STATE),
    entries: [{ id: "frozen-subscription", title: "정기 구독", amount: 30_000, kind: "expense", cadence: "fixed", category: "개인 고정지출", date: "2026-01-15", repeat: "monthly", account: "계좌", settled: false }],
  }, [], "2026-10-01", "2026-10-01T00:00:00.000Z");
  const scenarios = createDefaultScenarios();
  scenarios[0].overrides = [{ entryId: "frozen-subscription", amount: 0, effectiveDate: "2026-11-01" }];
  return {
    userId: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11", version: 1, baseline, scenarios, revision: 3,
    createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-02T00:00:00.000Z",
  };
}

describe("scenario backup validation", () => {
  it("accepts old backups without introducing a destructive empty dataset", () => {
    const data = { ledgerEntries: [] };
    validateScenarioBackup(data);
    expect(data).not.toHaveProperty("ledgerScenarioWorkspaces");
  });

  it("accepts an explicit empty dataset and self-contained frozen inputs", () => {
    const empty = { ledgerScenarioWorkspaces: [] };
    expect(() => validateScenarioBackup(empty)).not.toThrow();
    const data = { ledgerEntries: [], ledgerScenarioWorkspaces: [workspace()] };
    expect(() => validateScenarioBackup(data)).not.toThrow();
    expect(data.ledgerScenarioWorkspaces[0].scenarios[0].overrides[0].amount).toBe(0);
  });

  it("rejects multiple workspaces, invalid financial snapshots and malformed revisions", () => {
    expect(() => validateScenarioBackup({ ledgerScenarioWorkspaces: [workspace(), workspace()] })).toThrow("시나리오 백업");
    for (const value of [
      { ...workspace(), revision: 0 },
      { ...workspace(), revisionToken: "not-a-token" },
      { ...workspace(), version: 2 },
      { ...workspace(), createdAt: "not-a-date" },
      { ...workspace(), baseline: { ...workspace().baseline, state: { entries: [] } } },
      { ...workspace(), scenarios: [{ id: "a", name: "대안", overrides: [{ entryId: "frozen-subscription", amount: -1, effectiveDate: "2026-11-01" }] }] },
    ]) expect(() => validateScenarioBackup({ ledgerScenarioWorkspaces: [value] })).toThrow("시나리오 백업");
  });

  it("accepts legacy workspaces without a revision token and current UUID tokens", () => {
    expect(() => validateScenarioBackup({ ledgerScenarioWorkspaces: [workspace()] })).not.toThrow();
    const data = { ledgerScenarioWorkspaces: [{ ...workspace(), revisionToken: "aa8c0178-2a11-4ac9-b417-c662514abeb5" }] };
    validateScenarioBackup(data);
    expect(data.ledgerScenarioWorkspaces[0].revisionToken).toBe("aa8c0178-2a11-4ac9-b417-c662514abeb5");
  });

  it("rejects overrides outside the frozen snapshot or comparison period", () => {
    for (const override of [
      { entryId: "another-users-entry", amount: null, effectiveDate: "2026-11-01" },
      { entryId: "frozen-subscription", amount: null, effectiveDate: "2027-10-01" },
    ]) {
      const row = workspace();
      row.scenarios[0].overrides = [override];
      expect(() => validateScenarioBackup({ ledgerScenarioWorkspaces: [row] })).toThrow("기준선");
    }
  });

  it("retains parsed snapshot fields and removes unrecognized nested fields", () => {
    const row = workspace();
    const data = { ledgerScenarioWorkspaces: [{ ...row, baseline: { ...row.baseline, unexpectedRuntimeData: "discard" } }] };
    validateScenarioBackup(data);
    expect(data.ledgerScenarioWorkspaces[0].baseline).not.toHaveProperty("unexpectedRuntimeData");
  });
});
