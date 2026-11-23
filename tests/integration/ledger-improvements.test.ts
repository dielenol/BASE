import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb, getPool } from "@/db/client";
import { availableItems, ledgerEntries, users } from "@/db/schema";
import { CASHFLOW_EXCLUSION_LIMIT, normalizeAvailableItems, buildCashflowProjection, getLedgerCashflowSourceId } from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE, getLedgerBudget, getOccurrences, type LedgerEntry } from "@/modules/ledger/domain";
import { saveRecurringLink } from "@/modules/ledger/recurring-links";
import { changeLedgerRecurringOccurrence, createLedgerEntry, deleteAvailableItem, deleteLedgerEntry, readAvailableItems, readLedgerState, replaceAvailableItems, resolveAvailableItem, saveAvailableItem, saveLedgerSettings, searchLedgerEntries, updateCashflowExclusions, updateLedgerEntriesBulk, updateLedgerEntry } from "@/modules/ledger/repository";

let ownerId: string;
let strangerId: string;
const createdUserIds = new Set<string>();
beforeEach(async () => {
  ownerId = randomUUID(); strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({ id, email: `ledger-improvement-${id}@life-os.test` })));
  createdUserIds.add(ownerId); createdUserIds.add(strangerId);
});
afterEach(async () => {
  if (createdUserIds.size) {
    await getDb().delete(availableItems).where(inArray(availableItems.userId, [...createdUserIds]));
    await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
    createdUserIds.clear();
  }
});
afterAll(async () => { await getPool().end(); });

function entry(patch: Partial<LedgerEntry> = {}): LedgerEntry {
  return { id: randomUUID(), title: "예정 연결 검증", amount: 100_000, date: "2026-09-15", kind: "expense", cadence: "variable", repeat: "none", category: "개인 생활비", account: "계좌", paymentMethod: "bank-account", settled: true, aggregationStatus: "included", ...patch };
}
async function plan(userId = ownerId) {
  return saveAvailableItem(userId, null, { date: "2026-09-15", name: "수리비 예정", amount: 100_000, kind: "expense", paymentMethod: "bank-account" });
}
function state() { return readLedgerState(ownerId, { includeClassificationSuggestions: false }); }

describe("ledger safety and history improvements", () => {
  it("restores planned cash flow when an edited linked actual loses eligibility", async () => {
    for (const patch of [{ aggregationStatus: "excluded" as const }, { settled: false }, { kind: "income" as const }, { repeat: "monthly" as const }]) {
      const planned = await plan();
      const actual = await createLedgerEntry(ownerId, entry());
      await resolveAvailableItem(ownerId, planned.id, { action: "link", entryId: actual.id });
      await updateLedgerEntry(ownerId, actual.id, { memo: "보존 검증" });
      expect((await readAvailableItems(ownerId)).find((row) => row.id === planned.id)?.status).toBe("linked");
      await updateLedgerEntry(ownerId, actual.id, patch);
      expect((await readAvailableItems(ownerId)).find((row) => row.id === planned.id)).toMatchObject({ status: "planned", linkedEntryId: null });
    }
    const planned = await plan();
    const actual = await createLedgerEntry(ownerId, entry());
    await resolveAvailableItem(ownerId, planned.id, { action: "link", entryId: actual.id });
    await updateLedgerEntriesBulk(ownerId, [actual.id], { aggregationStatus: "excluded" });
    expect((await readAvailableItems(ownerId)).find((row) => row.id === planned.id)).toMatchObject({ status: "planned", linkedEntryId: null });
  });

  it("updates only explicit bulk fields and refuses a mixed-owner selection", async () => {
    const first = await createLedgerEntry(ownerId, entry({ aggregationStatus: "review" }));
    const second = await createLedgerEntry(strangerId, entry());
    await updateLedgerEntriesBulk(ownerId, [first.id], { paymentMethod: "cash" });
    expect((await state()).entries[0]).toMatchObject({ category: "개인 생활비", aggregationStatus: "review", paymentMethod: "cash" });
    await expect(updateLedgerEntriesBulk(ownerId, [first.id, second.id], { category: "기타" })).rejects.toMatchObject({ status: 404 });
    expect((await state()).entries[0].category).toBe("개인 생활비");
  });

  it("converts a plan once under concurrent requests and restores it when the actual is removed", async () => {
    const planned = await plan();
    const input = { action: "convert" as const, date: "2026-09-16", amount: 95_000, account: "은행", category: "기타" as const };
    const attempts = await Promise.allSettled([resolveAvailableItem(ownerId, planned.id, input), resolveAvailableItem(ownerId, planned.id, input)]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === "rejected")).toHaveLength(1);
    const after = await state();
    expect(after.entries).toHaveLength(1);
    const plans = await readAvailableItems(ownerId);
    expect(plans[0]).toMatchObject({ status: "linked", linkedEntryId: after.entries[0].id });
    const projection = buildCashflowProjection({ state: after, items: normalizeAvailableItems(plans, "2026-09-15"), startDate: "2026-09-14", endDate: "2026-09-30" });
    expect(projection.summary.cashExpense).toBe(95_000);
    await expect(replaceAvailableItems(ownerId, [])).rejects.toMatchObject({ status: 409 });
    await deleteLedgerEntry(ownerId, after.entries[0].id);
    expect((await readAvailableItems(ownerId))[0]).toMatchObject({ status: "planned", linkedEntryId: null });
  });

  it("isolates owners, enforces one plan per actual and keeps cancellation history", async () => {
    const planned = await plan();
    const another = await plan();
    const actual = await createLedgerEntry(ownerId, entry({ amount: 110_000 }));
    const foreign = await createLedgerEntry(strangerId, entry());
    await expect(resolveAvailableItem(strangerId, planned.id, { action: "cancel" })).rejects.toMatchObject({ status: 404 });
    await expect(resolveAvailableItem(ownerId, planned.id, { action: "link", entryId: foreign.id })).rejects.toMatchObject({ status: 404 });
    await resolveAvailableItem(ownerId, planned.id, { action: "link", entryId: actual.id });
    await expect(resolveAvailableItem(ownerId, another.id, { action: "link", entryId: actual.id })).rejects.toMatchObject({ status: 409 });
    await resolveAvailableItem(ownerId, another.id, { action: "cancel" });
    expect((await readAvailableItems(ownerId)).map((item) => item.status)).toEqual(["linked", "cancelled"]);
    await expect(saveAvailableItem(ownerId, another.id, { name: "다시 생성", amount: 1, kind: "expense", paymentMethod: "cash" })).rejects.toMatchObject({ status: 409 });
    await expect(deleteAvailableItem(strangerId, planned.id)).rejects.toMatchObject({ status: 404 });
    await deleteAvailableItem(ownerId, planned.id);
    expect((await readAvailableItems(ownerId))).toHaveLength(1);
    expect((await state()).entries).toHaveLength(1);
  });

  it("preserves past and future amounts when editing one scheduled occurrence", async () => {
    const recurring = await createLedgerEntry(ownerId, entry({ date: "2026-01-15", settled: false, cadence: "fixed", repeat: "monthly", occurrenceDay: 15 }));
    await changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-09-15", scope: "once", action: "update", patch: { amount: 140_000 } });
    const saved = await state();
    expect(saved.entries.find((row) => row.id === recurring.id)).toMatchObject({ amount: 100_000, date: "2026-01-15", skippedOccurrenceDates: ["2026-09-15"] });
    const occurrences = getOccurrences(saved.entries, "2026-08-01", "2026-10-31");
    expect(occurrences.map((row) => [row.occurrenceDate, row.amount])).toEqual([["2026-10-15", 100_000], ["2026-09-15", 140_000], ["2026-08-15", 100_000]]);
    await expect(changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-09-15", scope: "once", action: "skip" })).rejects.toMatchObject({ status: 409 });
  });

  it("splits future schedules, moves compatible actual links and preserves earlier unmatched occurrences", async () => {
    const recurring = await createLedgerEntry(ownerId, entry({ date: "2026-01-15", settled: false, cadence: "fixed", repeat: "monthly", occurrenceDay: 15 }));
    const actual = await createLedgerEntry(ownerId, entry({ date: "2026-10-15", amount: 125_000 }));
    await saveRecurringLink(ownerId, { actualEntryId: actual.id, recurringEntryId: recurring.id, occurrenceDate: "2026-10-15", decision: "matched" });
    const split = await changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-09-15", scope: "future", action: "update", patch: { amount: 120_000 } });
    const saved = await state();
    expect(saved.entries.find((row) => row.id === recurring.id)).toMatchObject({ amount: 100_000, endDate: "2026-09-14" });
    expect(saved.entries.find((row) => row.id === actual.id)).toMatchObject({ recurringEntryId: split.replacementId, recurringOccurrenceDate: "2026-10-15" });
    expect(getOccurrences(saved.entries, "2026-08-01", "2026-11-30").map((row) => [row.occurrenceDate, row.amount])).toEqual([["2026-11-15", 120_000], ["2026-10-15", 125_000], ["2026-09-15", 120_000], ["2026-08-15", 100_000]]);
  });

  it("retains an automatic actual match when a future price changes and rejects editing that settled occurrence alone", async () => {
    const recurring = await createLedgerEntry(ownerId, entry({ date: "2026-01-15", settled: false, cadence: "fixed", repeat: "monthly", occurrenceDay: 15 }));
    const actual = await createLedgerEntry(ownerId, entry({ date: "2026-10-15" }));
    await expect(changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-10-15", scope: "once", action: "update", patch: { amount: 200_000 } })).rejects.toMatchObject({ status: 409 });
    const split = await changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-09-15", scope: "future", action: "update", patch: { amount: 200_000 } });
    const saved = await state();
    expect(saved.entries.find((row) => row.id === actual.id)).toMatchObject({ recurringEntryId: split.replacementId, recurringDecision: "matched" });
    expect(getOccurrences(saved.entries, "2026-10-01", "2026-10-31")).toMatchObject([{ sourceId: actual.id, amount: 100_000 }]);
  });

  it("skips one or later occurrences without deleting past schedules and rejects foreign writes", async () => {
    const recurring = await createLedgerEntry(ownerId, entry({ date: "2026-01-31", settled: false, cadence: "fixed", repeat: "monthly", occurrenceDay: 31 }));
    await expect(changeLedgerRecurringOccurrence(strangerId, { entryId: recurring.id, occurrenceDate: "2026-02-28", scope: "once", action: "skip" })).rejects.toMatchObject({ status: 404 });
    await changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-02-28", scope: "once", action: "skip" });
    await changeLedgerRecurringOccurrence(ownerId, { entryId: recurring.id, occurrenceDate: "2026-04-30", scope: "future", action: "skip" });
    expect(getOccurrences((await state()).entries, "2026-01-01", "2026-12-31").map((row) => row.occurrenceDate)).toEqual(["2026-03-31", "2026-01-31"]);
  });

  it("saves independent accounting-month budgets while retaining legacy fallback and owner isolation", async () => {
    const baseline = { budgets: { ...EMPTY_LEDGER_STATE.budgets, 기타: 55_000 }, budgetExcludedCategories: [], classificationRules: [], merchantAliases: [] };
    await saveLedgerSettings(ownerId, baseline);
    await saveLedgerSettings(ownerId, { ...baseline, budgetMonth: "2026-09", budgets: { ...baseline.budgets, 기타: 100_000 } });
    await saveLedgerSettings(ownerId, { ...baseline, budgetMonth: "2026-10", budgets: { ...baseline.budgets, 기타: 120_000 } });
    const saved = await state();
    expect(getLedgerBudget(saved, "2026-08").budgets.기타).toBe(55_000);
    expect(getLedgerBudget(saved, "2026-09").budgets.기타).toBe(100_000);
    expect(getLedgerBudget(saved, "2026-10").budgets.기타).toBe(120_000);
    expect((await readLedgerState(strangerId, { includeClassificationSuggestions: false })).monthlyBudgets).toEqual({});
  });

  it("keeps concurrent cash-flow exclusions per owner without changing the ledger or other settings", async () => {
    const actual = await createLedgerEntry(ownerId, entry());
    const excluded = getLedgerCashflowSourceId(actual.id, "2026-09-15");
    const others = ["2026-09-16", "2026-09-17", "2026-09-18"].map((date) => getLedgerCashflowSourceId("other", date));
    // The first writers race on a settings row that does not exist yet.
    await Promise.all([excluded, ...others].map((key) => updateCashflowExclusions(ownerId, { add: [key], remove: [] }, "2026-09-01")));
    expect((await state()).cashflowExclusions).toEqual([excluded, ...others].sort());
    expect((await readLedgerState(strangerId, { includeClassificationSuggestions: false })).cashflowExclusions).toEqual([]);

    await saveLedgerSettings(ownerId, { cashReserve: 500_000, budgets: EMPTY_LEDGER_STATE.budgets, budgetExcludedCategories: [], classificationRules: [], merchantAliases: [] });
    expect(await updateCashflowExclusions(ownerId, { add: [], remove: others }, "2026-09-01")).toEqual([excluded]);
    const saved = await state();
    expect(saved).toMatchObject({ cashReserve: 500_000, cashflowExclusions: [excluded] });
    expect(saved.entries[0]).toMatchObject({ id: actual.id, amount: 100_000, aggregationStatus: "included" });
    const projection = buildCashflowProjection({ state: saved, items: [], startDate: "2026-09-01", endDate: "2026-09-30" });
    expect(projection.rows).toEqual([]);
    expect(projection.excludedRows.map((row) => row.sourceId)).toEqual([excluded]);
    expect(projection.summary.finalCashBalance).toBe(500_000);

    // A change that would pass the limit is refused as a whole and leaves the saved list alone.
    const tooMany = Array.from({ length: CASHFLOW_EXCLUSION_LIMIT }, (_, index) => getLedgerCashflowSourceId(`bulk-${index}`, "2026-09-20"));
    await expect(updateCashflowExclusions(ownerId, { add: tooMany, remove: [] }, "2026-09-01")).rejects.toMatchObject({ status: 422, code: "CASHFLOW_EXCLUSION_LIMIT" });
    expect((await state()).cashflowExclusions).toEqual([excluded]);

    // An occurrence older than the retention window is dropped with the next change.
    expect(await updateCashflowExclusions(ownerId, { add: [getLedgerCashflowSourceId("new", "2028-01-10")], remove: [] }, "2028-01-01"))
      .toEqual([getLedgerCashflowSourceId("new", "2028-01-10")]);
    expect(await updateCashflowExclusions(ownerId, null, "2028-01-01")).toEqual([]);
    expect((await state()).cashflowExclusions).toEqual([]);
  });

  it("searches all history with literal wildcards, total counts and stable pages without owner leakage", async () => {
    await getDb().insert(ledgerEntries).values(Array.from({ length: 103 }, (_, index) => ({ ...entry({ id: `history-${String(index).padStart(3, "0")}`, title: `older_100% 기록 ${index}`, date: "2020-01-01" }), userId: ownerId, classificationSource: "manual" })));
    await createLedgerEntry(strangerId, entry({ title: "older_100% 다른 사용자" }));
    await createLedgerEntry(ownerId, entry({ title: "olderX100x 검색 제외" }));
    const first = await searchLedgerEntries(ownerId, { query: "older_100%", page: 1 });
    const second = await searchLedgerEntries(ownerId, { query: "older_100%", page: 2 });
    expect(first.total).toBe(103); expect(first.entries).toHaveLength(100); expect(second.entries).toHaveLength(3);
    expect(first.entries[0].id).toBe("history-000"); expect(second.entries[0].id).toBe("history-100");
    expect(new Set([...first.entries, ...second.entries].map((row) => row.id)).size).toBe(103);
    expect(await getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, ownerId))).toHaveLength(104);
  });
});
