import { describe, expect, it } from "vitest";
import { buildCashflowProjection, normalizeAvailableItems } from "@/modules/ledger/cashflow";
import { summarizeRegisteredCards } from "@/modules/ledger/credit-card-catalog";
import { buildLedgerAnalytics, EMPTY_LEDGER_STATE, getLedgerBudget, getOccurrences, type LedgerEntry } from "@/modules/ledger/domain";
import { ledgerBulkUpdateSchema, ledgerEntryPatchSchema, ledgerRecurringChangeSchema, ledgerSearchSchema, ledgerSettingsUpdateSchema } from "@/modules/ledger/schemas";

const entry: LedgerEntry = { id: "actual", title: "수리비", amount: 95_000, date: "2026-09-15", kind: "expense", cadence: "variable", repeat: "none", category: "기타", account: "계좌", paymentMethod: "bank-account", settled: true };

describe("ledger improvements", () => {
  it("counts a linked actual exactly once and excludes cancelled plans including card obligations", () => {
    const items = normalizeAvailableItems([
      { id: "plan", date: "2026-09-14", name: "수리 예정", amount: 100_000, kind: "expense", paymentMethod: "bank-account", status: "linked", linkedEntryId: "actual", memo: null },
      { id: "cancelled", date: "2026-09-13", name: "취소한 카드 예정", amount: 30_000, kind: "expense", paymentMethod: "credit-card", cardPaymentDay: 25, status: "cancelled", memo: null },
      { id: "legacy", date: "2026-09-16", name: "남은 예정", amount: 10_000, kind: "expense", paymentMethod: "cash", memo: null },
    ], "2026-09-14");
    const result = buildCashflowProjection({ state: { ...EMPTY_LEDGER_STATE, entries: [entry], cashReserve: 200_000 }, items, startDate: "2026-09-14", endDate: "2026-09-30" });
    expect(result.rows).toHaveLength(2);
    expect(result.summary).toMatchObject({ cashExpense: 105_000, finalAvailableBalance: 95_000, openingCardOutstanding: 0, cardPayment: 0 });
    expect(items[2].status).toBe("planned");
  });

  it("skips only the specified clamped monthly or daily occurrence", () => {
    const recurring = { ...entry, date: "2026-01-31", repeat: "monthly" as const, occurrenceDay: 31, skippedOccurrenceDates: ["2026-02-28"] };
    expect(getOccurrences([recurring], "2026-01-01", "2026-03-31").map((item) => item.occurrenceDate)).toEqual(["2026-03-31", "2026-01-31"]);
    const daily = { ...recurring, date: "2026-09-14", repeat: "daily" as const, skippedOccurrenceDates: ["2026-09-15"] };
    expect(getOccurrences([daily], "2026-09-14", "2026-09-16").map((item) => item.occurrenceDate)).toEqual(["2026-09-16", "2026-09-14"]);
  });

  it("uses a saved accounting-month budget without modifying other months or the fallback", () => {
    const state = { ...EMPTY_LEDGER_STATE, entries: [entry], monthlyBudgets: { "2026-10": { budgets: { ...EMPTY_LEDGER_STATE.budgets, 기타: 110_000 }, excludedCategories: [] } } };
    expect(getLedgerBudget(state, "2026-09").budgets).toEqual(EMPTY_LEDGER_STATE.budgets);
    const result = buildLedgerAnalytics(state, "2026-10");
    expect(result.categoryMonthly.find((item) => item.category === "기타")).toMatchObject({ budget: 110_000, amount: 95_000, remaining: 15_000 });
    expect(state.budgets).toEqual(EMPTY_LEDGER_STATE.budgets);
  });

  it("leaves unknown card fees out and includes only registered catalog products", () => {
    expect(summarizeRegisteredCards([{ id: "a", name: "생활카드", catalogCardId: "hyundai-z-work-edition2", statementClosingDay: 10, paymentDay: 25 }, { id: "b", name: "직접 등록", statementClosingDay: 10, paymentDay: 25 }])).toEqual({ count: 2, knownCount: 1, unknownCount: 1, annualFee: 20_000, minimumPerformance: 500_000 });
  });

  it("does not invent omitted bulk values and validates month, occurrence and query boundaries", () => {
    expect(ledgerEntryPatchSchema.parse({ amount: 1 })).toEqual({ amount: 1 });
    expect(ledgerEntryPatchSchema.parse({ endDate: null })).toEqual({ endDate: null });
    expect(ledgerBulkUpdateSchema.parse({ ids: ["a"], patch: { paymentMethod: "cash" } }).patch).toEqual({ paymentMethod: "cash" });
    expect(ledgerBulkUpdateSchema.safeParse({ ids: ["a"], patch: {} }).success).toBe(false);
    expect(ledgerSettingsUpdateSchema.safeParse({ budgets: EMPTY_LEDGER_STATE.budgets, budgetExcludedCategories: [], classificationRules: [], budgetMonth: "2026-13" }).success).toBe(false);
    expect(ledgerRecurringChangeSchema.safeParse({ entryId: "a", occurrenceDate: "2026-02-30", scope: "once", action: "skip" }).success).toBe(false);
    expect(ledgerRecurringChangeSchema.safeParse({ entryId: "a", occurrenceDate: "2026-02-28", scope: "future", action: "update", patch: {} }).success).toBe(false);
    expect(ledgerSearchSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(ledgerSearchSchema.parse({ page: "2" })).toMatchObject({ page: 2, query: "" });
  });
});
