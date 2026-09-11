import { describe, expect, it } from "vitest";

import { buildCashflowProjection } from "@/modules/ledger/cashflow";
import {
  EMPTY_LEDGER_STATE,
  buildLedgerAnalytics,
  getEntryCreditCard,
  getLedgerReconciliation,
  getOccurrences,
  type LedgerEntry,
} from "@/modules/ledger/domain";

const scheduled: LedgerEntry = {
  id: "recurring", title: "마이 시큐리티", amount: 600, kind: "expense", cadence: "fixed",
  category: "개인 고정지출", date: "2026-01-22", repeat: "monthly", occurrenceDay: 22,
  account: "카드", paymentMethod: "credit-card", settled: true, aggregationStatus: "included",
};
const actual: LedgerEntry = {
  ...scheduled, id: "actual", title: "마이시큐리티", date: "2026-08-22", repeat: "none",
  cadence: "variable", source: "hyundai-card", occurrenceDay: null,
};
const reconcile = (entries: LedgerEntry[]) => getLedgerReconciliation(entries, "2026-08-14", "2026-09-13");
const manualLink = (patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  ...actual, recurringDecision: "matched", recurringEntryId: scheduled.id,
  recurringOccurrenceDate: "2026-08-22", ...patch,
});

describe("recurring occurrence reconciliation", () => {
  it("counts an exact actual transaction once in its own month and keeps later schedules", () => {
    const entries = [scheduled, actual];
    const result = reconcile(entries);
    expect(result.matches).toMatchObject([{ automatic: true }]);
    expect(result.reviews).toEqual([]);
    expect(result.occurrences).toMatchObject([{
      id: actual.id, amount: 600, occurrenceDate: actual.date, repeat: "none", cadence: "fixed",
      recurringSourceId: scheduled.id, scheduledDate: actual.date, recurringMatch: "automatic",
    }]);
    expect(buildLedgerAnalytics({ ...EMPTY_LEDGER_STATE, entries }, "2026-09"))
      .toMatchObject({ monthlyExpense: 600, fixedExpense: 600 });
    expect(getOccurrences(entries, "2026-09-14", "2026-10-13"))
      .toMatchObject([{ id: scheduled.id, occurrenceDate: "2026-09-22", amount: 600 }]);
    expect(entries).toEqual([scheduled, actual]);
  });

  it("requires confirmation when the amount or withdrawal date differs", () => {
    const result = reconcile([scheduled, { ...actual, amount: 650, date: "2026-08-24" }]);
    expect(result.matches).toEqual([]);
    expect(result.occurrences).toHaveLength(2);
    expect(result.reviews).toMatchObject([{ candidates: [{ id: actual.id }] }]);
  });

  it("preserves the chosen actual amount and date across the accounting-month boundary", () => {
    const recurring = { ...scheduled, date: "2026-01-13", occurrenceDay: 13, amount: 300_000 };
    const paid = manualLink({ date: "2026-09-14", amount: 318_340, recurringOccurrenceDate: "2026-09-13" });
    const state = { ...EMPTY_LEDGER_STATE, entries: [recurring, paid] };
    const september = buildLedgerAnalytics(state, "2026-09");
    expect(september.monthlyExpense).toBe(0);
    const october = buildLedgerAnalytics(state, "2026-10");
    expect(october.monthlyExpense).toBe(618_340); // September actual + October scheduled.
    expect(october.monthlyOccurrences.find((item) => item.id === paid.id))
      .toMatchObject({ amount: 318_340, occurrenceDate: "2026-09-14", scheduledDate: "2026-09-13" });
  });

  it.each([
    [scheduled, actual, { ...actual, id: "actual-2" }],
    [scheduled, { ...scheduled, id: "recurring-2" }, actual],
  ])("leaves non-unique exact matches for review", (...entries) => {
    const result = reconcile(entries);
    expect(result.matches).toEqual([]);
    expect(result.occurrences).toHaveLength(entries.length);
    expect(result.reviews.length).toBeGreaterThan(0);
  });

  it("honors a separate decision without suppressing either record", () => {
    const result = reconcile([scheduled, manualLink({ recurringDecision: "separate" })]);
    expect(result.matches).toEqual([]);
    expect(result.reviews).toEqual([]);
    expect(result.occurrences).toHaveLength(2);
    expect(result.separated).toMatchObject([{ scheduled: { id: scheduled.id }, actual: { id: actual.id } }]);
  });

  it("gives the explicit chosen schedule precedence over an automatic match", () => {
    const second = { ...scheduled, id: "chosen", title: "직접 확인한 의무" };
    const result = reconcile([scheduled, second, manualLink({ recurringEntryId: second.id })]);
    expect(result.matches).toMatchObject([{ scheduled: { id: second.id }, automatic: false }]);
    expect(result.occurrences.map((entry) => entry.id).sort()).toEqual([actual.id, scheduled.id].sort());
  });

  it.each([
    { aggregationStatus: "excluded" as const },
    { aggregationStatus: "review" as const },
    { paymentMethod: "bank-account" as const },
    { installment: { totalAmount: 1200, totalMonths: 2 } },
    { date: "2026-08-30" },
    { source: "manual" as const, settled: false },
  ])("never suppresses the schedule for an ineligible actual: %o", (patch) => {
    const result = reconcile([scheduled, manualLink(patch)]);
    expect(result.matches).toEqual([]);
    expect(result.occurrences.some((entry) => entry.id === scheduled.id)).toBe(true);
  });

  it("does not link a nonexistent occurrence after the recurring item ended", () => {
    expect(reconcile([{ ...scheduled, endDate: "2026-08-21" }, manualLink()]).matches).toEqual([]);
  });

  it("restores the scheduled occurrence when its actual transaction is absent", () => {
    expect(reconcile([scheduled]).occurrences).toMatchObject([{ id: scheduled.id, amount: 600 }]);
  });
});

const card = { id: "naver", name: "네이버 현대카드", statementClosingDay: 14, paymentDay: 25 };

describe("legacy card linkage", () => {
  it("resolves a unique exact card name and preserves explicit or ambiguous choices", () => {
    const entry = { ...scheduled, account: card.name };
    expect(getEntryCreditCard(entry, [card])).toEqual(card);
    expect(getEntryCreditCard({ ...entry, account: "현대카드" }, [card])).toBeUndefined();
    expect(getEntryCreditCard(entry, [card, { ...card, id: "another" }])).toBeUndefined();
    expect(getEntryCreditCard({ ...entry, cardPaymentDay: 19 }, [card])).toBeUndefined();
    expect(getEntryCreditCard({ ...entry, paymentMethod: "cash" }, [card])).toBeUndefined();
    expect(getEntryCreditCard({ ...entry, creditCardId: "missing" }, [card])).toBeUndefined();
  });

  it("uses the inherited card billing date once for a linked fixed charge with variable spending hidden", () => {
    const fixed = { ...scheduled, date: "2026-09-12", occurrenceDay: 12, account: card.name };
    const paid = { ...actual, date: "2026-09-12", account: "가져온 카드" };
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [card], entries: [fixed, paid] },
      items: [], startDate: "2026-09-12", endDate: "2026-09-30", includeVariableEntries: false,
    });
    expect(projection.rows).toMatchObject([
      { eventType: "card-charge", date: "2026-09-12", amount: 600 },
      { eventType: "card-payment", date: "2026-09-25", amount: 600 },
    ]);
    expect(projection.rows).toHaveLength(2);
    expect(projection.summary.cardPayment).toBe(600);
  });

  it("does not merge identical charges from different registered cards", () => {
    const other = { ...card, id: "other", name: "다른 카드" };
    const result = getLedgerReconciliation([
      { ...scheduled, account: card.name }, { ...actual, account: other.name },
    ], "2026-08-14", "2026-09-13", [card, other]);
    expect(result.matches).toEqual([]);
    expect(result.reviews).toEqual([]);
    expect(result.occurrences).toHaveLength(2);
  });
});
