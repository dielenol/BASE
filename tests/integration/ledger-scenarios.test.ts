import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerScenarioWorkspaces, users } from "@/db/schema";
import type { LedgerEntry } from "@/modules/ledger/domain";
import { createLedgerEntry, deleteLedgerEntry, readLedgerState, updateLedgerEntry } from "@/modules/ledger/repository";
import { readScenarioPageData, saveScenarioWorkspace } from "@/modules/ledger/scenario-repository";

let ownerId: string;
let strangerId: string;
const createdUserIds = new Set<string>();
const today = "2026-10-27";
beforeEach(async () => {
  ownerId = randomUUID(); strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({ id, email: `scenarios-${id}@life-os.test` })));
  createdUserIds.add(ownerId); createdUserIds.add(strangerId);
});
afterEach(async () => {
  if (createdUserIds.size) await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
  createdUserIds.clear();
});
afterAll(async () => {
  try { if (createdUserIds.size) await getDb().delete(users).where(inArray(users.id, [...createdUserIds])); }
  finally { await getPool().end(); }
});

function expense(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return { id: `scenario-expense-${randomUUID()}`, title: "월세", amount: 500_000, kind: "expense", cadence: "fixed", category: "공용 고정지출", date: "2026-01-01", repeat: "monthly", occurrenceDay: 28, account: "생활비", settled: false, paymentMethod: "bank-account", aggregationStatus: "included", source: "manual", ...overrides };
}
const scenarios = (entryId: string) => [{ id: "scenario-a", name: "절감안 A", overrides: [{ entryId, amount: 400_000, effectiveDate: today }] }];
async function firstInput(entryId?: string, userId = ownerId) {
  const page = await readScenarioPageData(userId, today);
  return { expectedRevision: null, expectedRevisionToken: null, expectedBaselineToken: page.currentBaselineToken, scenarios: entryId ? scenarios(entryId) : [] };
}
const state = (userId = ownerId) => readLedgerState(userId, { includeClassificationSuggestions: false });

describe("expense scenario persistence", () => {
  it("captures server snapshots, isolates owners and never mutates the original ledger", async () => {
    const entry = await createLedgerEntry(ownerId, expense());
    const before = await state();
    const saved = await saveScenarioWorkspace(ownerId, await firstInput(entry.id), today);
    expect(saved.workspace.revision).toBe(1);
    expect(saved.workspace.revisionToken).toMatch(/^[a-f0-9-]{36}$/);
    expect(saved.workspace.baseline.state.entries).toContainEqual(expect.objectContaining({ id: entry.id, amount: 500_000 }));
    expect(await state()).toEqual(before);
    expect((await readScenarioPageData(strangerId, today)).workspace).toBeNull();
    await expect(saveScenarioWorkspace(strangerId, await firstInput(entry.id, strangerId), today)).rejects.toMatchObject({ status: 400, code: "INVALID_SCENARIO_OVERRIDE" });
    expect((await readScenarioPageData(ownerId, today)).workspace).toEqual(saved.workspace);
  });

  it("preserves the captured source through ledger edits/deletion until explicit rebase", async () => {
    const entry = await createLedgerEntry(ownerId, expense());
    const first = await saveScenarioWorkspace(ownerId, await firstInput(entry.id), today);
    await updateLedgerEntry(ownerId, entry.id, { amount: 600_000 });
    const second = await saveScenarioWorkspace(ownerId, { expectedRevision: 1, expectedRevisionToken: first.workspace.revisionToken, scenarios: scenarios(entry.id) }, today);
    expect(second.workspace.baseline).toEqual(first.workspace.baseline);
    expect(second.workspace.revisionToken).not.toBe(first.workspace.revisionToken);
    expect(second.currentBaseline.state.entries[0].amount).toBe(600_000);
    const rebased = await saveScenarioWorkspace(ownerId, { expectedRevision: 2, expectedRevisionToken: second.workspace.revisionToken, scenarios: scenarios(entry.id), refreshBaseline: true }, "2026-11-01");
    expect(rebased.workspace.baseline.state.entries[0].amount).toBe(600_000);
    expect(rebased.workspace.scenarios[0].overrides[0].effectiveDate).toBe("2026-11-01");
    await deleteLedgerEntry(ownerId, entry.id);
    const retained = await saveScenarioWorkspace(ownerId, { expectedRevision: 3, expectedRevisionToken: rebased.workspace.revisionToken, scenarios: scenarios(entry.id).map((item) => ({ ...item, overrides: item.overrides.map((override) => ({ ...override, effectiveDate: "2026-11-01" })) })) }, "2026-11-01");
    expect(retained.workspace.baseline).toEqual(rebased.workspace.baseline);
    await expect(saveScenarioWorkspace(ownerId, { expectedRevision: 4, expectedRevisionToken: retained.workspace.revisionToken, scenarios: retained.workspace.scenarios, refreshBaseline: true }, "2026-11-01")).rejects.toMatchObject({ status: 409, code: "SCENARIO_BASELINE_CONFLICT", details: { entryIds: [entry.id] } });
    expect((await readScenarioPageData(ownerId, today)).workspace?.revision).toBe(4);
  });

  it("atomically rejects concurrent first saves and stale updates", async () => {
    const entry = await createLedgerEntry(ownerId, expense());
    const input = await firstInput(entry.id);
    const first = await Promise.allSettled([saveScenarioWorkspace(ownerId, input, today), saveScenarioWorkspace(ownerId, input, today)]);
    expect(first.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(first.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409, code: "SCENARIO_REVISION_CONFLICT" } });
    const saved = (await readScenarioPageData(ownerId, today)).workspace!;
    const update = { ...input, expectedRevision: 1, expectedRevisionToken: saved.revisionToken };
    const second = await Promise.allSettled([saveScenarioWorkspace(ownerId, update, today), saveScenarioWorkspace(ownerId, update, today)]);
    expect(second.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(second.find((result) => result.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    expect((await readScenarioPageData(ownerId, today)).workspace?.revision).toBe(2);
    await expect(saveScenarioWorkspace(ownerId, input, today)).rejects.toMatchObject({ status: 409 });
  });

  it("requires explicit confirmation when the first displayed baseline changes", async () => {
    const entry = await createLedgerEntry(ownerId, expense());
    const initial = await firstInput(entry.id);
    await updateLedgerEntry(ownerId, entry.id, { amount: 600_000 });
    await expect(saveScenarioWorkspace(ownerId, initial, today)).rejects.toMatchObject({ status: 409, code: "SCENARIO_BASELINE_CHANGED" });
    expect((await readScenarioPageData(ownerId, today)).workspace).toBeNull();
    await expect(saveScenarioWorkspace(ownerId, { ...initial, expectedBaselineToken: undefined }, today)).rejects.toMatchObject({ status: 409, code: "SCENARIO_BASELINE_CHANGED" });
    const confirmed = await saveScenarioWorkspace(ownerId, { ...initial, refreshBaseline: true }, "2026-10-28");
    expect(confirmed.workspace.baseline.startDate).toBe("2026-10-28");
    expect(confirmed.workspace.baseline.state.entries[0].amount).toBe(600_000);
    expect(confirmed.workspace.scenarios[0].overrides[0].effectiveDate).toBe("2026-10-28");
  });

  it("treats a midnight horizon change as a new baseline rather than silently clamping", async () => {
    const entry = await createLedgerEntry(ownerId, expense());
    const initial = await firstInput(entry.id);
    await expect(saveScenarioWorkspace(ownerId, initial, "2026-10-28")).rejects.toMatchObject({ status: 409, code: "SCENARIO_BASELINE_CHANGED" });
    expect((await readScenarioPageData(ownerId, today)).workspace).toBeNull();
  });

  it("rejects ineligible references and cascades workspace removal with its owner", async () => {
    const entry = await createLedgerEntry(ownerId, expense({ cadence: "variable" }));
    await expect(saveScenarioWorkspace(ownerId, await firstInput(entry.id), today)).rejects.toMatchObject({ status: 400 });
    await saveScenarioWorkspace(ownerId, await firstInput(), today);
    await getDb().delete(users).where(eq(users.id, ownerId));
    expect(await getDb().select().from(ledgerScenarioWorkspaces).where(eq(ledgerScenarioWorkspaces.userId, ownerId))).toEqual([]);
  });
});
