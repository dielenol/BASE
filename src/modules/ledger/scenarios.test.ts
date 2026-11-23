import { describe, expect, it } from "vitest";
import { buildCashflowProjection } from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE, type LedgerEntry, type LedgerState } from "@/modules/ledger/domain";
import {
  buildScenarioComparison, createDefaultScenarios, createScenarioBaseline,
  getScenarioEntries, isScenarioBaselineStale,
} from "@/modules/ledger/scenarios";

const recurring = (patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "subscription", title: "정기 구독", amount: 100, kind: "expense", cadence: "fixed",
  category: "개인 고정지출", date: "2026-01-15", repeat: "monthly", occurrenceDay: 15,
  account: "생활비", paymentMethod: "bank-account", settled: false, ...patch,
});
const ledger = (entries: LedgerEntry[] = [], cashReserve = 1_000): LedgerState => ({
  ...structuredClone(EMPTY_LEDGER_STATE), entries, cashReserve,
});

describe("expense scenario calculations", () => {
  it("assigns a loan shifted across the accounting-period boundary to its actual cash period in every scenario", () => {
    const loan = recurring({ id: "loan", category: "대출", title: "대출 상환", date: "2026-06-13", occurrenceDay: 13,
      endDate: "2026-06-13", loan: { loanKind: "amortized", repaymentMethod: "equal-principal",
        principalAmount: 100, annualInterestRate: 0, totalPaymentMonths: 1, monthlyPaymentAmount: 100 } });
    const baseline = createScenarioBaseline(ledger([loan]), [], "2026-06-01");
    const results = buildScenarioComparison(baseline, createDefaultScenarios());
    for (const result of results) {
      expect(result.projection.rows).toHaveLength(1);
      expect(result.projection.rows[0]).toMatchObject({ date: "2026-06-15", contractualDate: "2026-06-13", amount: 100 });
      expect(result.months[0]).toMatchObject({ month: "2026-06", endDate: "2026-06-13", expense: 0, finalCashBalance: 1_000 });
      expect(result.months[1]).toMatchObject({ month: "2026-07", startDate: "2026-06-14", expense: 100,
        finalCashBalance: 900, minimumCashDate: "2026-06-15" });
      expect(result.months.slice(2).every((month) => month.expense === 0 && month.finalCashBalance === 900)).toBe(true);
      expect(result).toMatchObject({ expenseReduction: 0, availableBalanceDifference: 0, minimumCashDate: "2026-06-15" });
    }
  });

  it("includes the prior month's final loan installment when the scenario begins before its March 3 payment", () => {
    const loan = recurring({ id: "loan", category: "대출", date: "2026-02-28", occurrenceDay: 28,
      endDate: "2026-02-28", loan: { loanKind: "amortized", repaymentMethod: "equal-principal",
        principalAmount: 100, annualInterestRate: 0, totalPaymentMonths: 1, monthlyPaymentAmount: 100 } });
    const [result] = buildScenarioComparison(createScenarioBaseline(ledger([loan]), [], "2026-03-01"), []);
    expect(result.projection.rows).toHaveLength(1);
    expect(result.projection.rows[0]).toMatchObject({ date: "2026-03-03", contractualDate: "2026-02-28" });
    expect(result.months[0]).toMatchObject({ month: "2026-03", expense: 100, finalCashBalance: 900,
      minimumCashDate: "2026-03-03" });
    expect(result.projection.summary.finalAvailableBalance).toBe(900);
  });

  it("produces the existing projection unchanged for empty alternatives without mutating inputs", () => {
    const state = ledger([recurring()]);
    const items = [{ id: "manual", date: "2026-07-20", name: "추가 지출", amount: 10,
      kind: "expense" as const, paymentMethod: "cash" as const }];
    const baseline = createScenarioBaseline(state, items, "2026-07-14", "2026-07-14T00:00:00Z");
    const scenarios = createDefaultScenarios();
    const before = structuredClone({ baseline, scenarios });
    const results = buildScenarioComparison(baseline, scenarios);
    const projection = buildCashflowProjection({ state, items,
      startDate: baseline.startDate, endDate: baseline.endDate });
    expect(results.map((item) => item.id)).toEqual(["baseline", "scenario-a", "scenario-b"]);
    for (const result of results) {
      expect(result.projection).toEqual(projection);
      expect(result.expenseReduction).toBe(0);
      expect(result.availableBalanceDifference).toBe(0);
      expect(result.months).toHaveLength(12);
    }
    expect({ baseline, scenarios }).toEqual(before);
    state.entries[0].amount = 9_999;
    items[0].amount = 500;
    expect(baseline.state.entries[0].amount).toBe(100);
    expect(baseline.items[0].amount).toBe(10);
    expect(createDefaultScenarios()).not.toBe(scenarios);
  });

  it("cancels inclusively from the effective date and preserves earlier cash occurrences", () => {
    const baseline = createScenarioBaseline(ledger([recurring()]), [], "2026-07-14");
    const [current, alternative] = buildScenarioComparison(baseline, [{ id: "a", name: "해지",
      overrides: [{ entryId: "subscription", amount: null, effectiveDate: "2026-08-15" }] }]);
    expect(current.projection.summary.cashExpense).toBe(1_200);
    expect(alternative.projection.summary.cashExpense).toBe(100);
    expect(alternative.expenseReduction).toBe(1_100);
    expect(alternative.availableBalanceDifference).toBe(1_100);
    expect(alternative.projection.rows.map((item) => item.occurrenceDate)).toEqual(["2026-07-15"]);
    expect(alternative.months[0].expenseReduction).toBe(0);
    expect(alternative.months[1].expenseReduction).toBe(100);
  });

  it.each(["automatic", "manual"])("preserves %s matched actuals before overriding remaining forecasts", (match) => {
    const schedule = recurring();
    const actual = recurring({ id: "actual", repeat: "none", date: "2026-07-15", settled: true,
      ...(match === "manual" ? { amount: 110, recurringDecision: "matched", recurringEntryId: schedule.id,
        recurringOccurrenceDate: "2026-07-15" } : {}) });
    const baseline = createScenarioBaseline(ledger([schedule, actual]), [], "2026-07-14");
    const [current, alternative] = buildScenarioComparison(baseline, [{ id: "a", name: "감액",
      overrides: [{ entryId: schedule.id, amount: 50, effectiveDate: "2026-07-14" }] }]);
    expect(current.projection.rows).toHaveLength(12);
    expect(alternative.projection.rows).toHaveLength(12);
    expect(alternative.projection.rows[0]).toMatchObject({ id: "ledger-actual-2026-07-15", amount: actual.amount });
    expect(alternative.expenseReduction).toBe(550);
    expect(alternative.projection.rows.filter((row) => row.amount === 50)).toHaveLength(11);
  });

  it("protects prior card charges and their upcoming payment while reducing only new consumption", () => {
    const state = ledger([recurring({ date: "2026-01-13", occurrenceDay: 13,
      paymentMethod: "credit-card", cardPaymentDay: 14 })]);
    const baseline = createScenarioBaseline(state, [], "2026-07-14");
    const [current, alternative] = buildScenarioComparison(baseline, [{ id: "a", name: "해지",
      overrides: [{ entryId: "subscription", amount: null, effectiveDate: "2026-01-01" }] }]);
    expect(current.projection.openingCardOutstanding).toBe(100);
    expect(alternative.projection.openingCardOutstanding).toBe(100);
    expect(alternative.projection.rows).toHaveLength(1);
    expect(alternative.projection.rows[0]).toMatchObject({ occurrenceDate: "2026-07-13",
      date: "2026-07-14", eventType: "card-payment", amount: 100 });
    expect(alternative.months[0]).toMatchObject({ expense: 0, finalCashBalance: 900 });
    expect(alternative.expenseReduction).toBe(1_200);
    expect(alternative.availableBalanceDifference).toBe(1_200);
    expect(current.projection.summary.cardPayment).toBe(1_200);
    expect(current.projection.summary.cardExpense).toBe(1_200);
    expect(current.projection.summary.finalCardOutstanding).toBe(100);
  });

  it("uses carried daily closing cash and the earliest minimum date, including no-event days", () => {
    const baseline = createScenarioBaseline(ledger([], 100), [
      { id: "expense", date: "2026-07-15", name: "지출", amount: 150, kind: "expense", paymentMethod: "cash" },
      { id: "income", date: "2026-08-15", name: "수입", amount: 100, kind: "income", paymentMethod: "cash" },
    ], "2026-07-14");
    const [result] = buildScenarioComparison(baseline, []);
    expect(result.minimumCashBalance).toBe(-50);
    expect(result.minimumCashDate).toBe("2026-07-15");
    expect(result.months[0]).toMatchObject({ month: "2026-08", startDate: "2026-07-14", endDate: "2026-08-13",
      minimumCashBalance: -50, minimumCashDate: "2026-07-15", requiredCash: 50, finalCashBalance: -50 });
    expect(result.months[1]).toMatchObject({ month: "2026-09", minimumCashBalance: -50,
      minimumCashDate: "2026-08-14", requiredCash: 50, finalCashBalance: 50 });
    expect(result.months[2]).toMatchObject({ minimumCashBalance: 50, minimumCashDate: "2026-09-14", requiredCash: 0 });
  });

  it("counts opening cash consistently even when start-day income raises the first close", () => {
    const baseline = createScenarioBaseline(ledger([], -100), [
      { id: "income", date: "2026-07-14", name: "수입", amount: 200, kind: "income", paymentMethod: "cash" },
    ], "2026-07-14");
    const [result] = buildScenarioComparison(baseline, []);
    expect(result).toMatchObject({ minimumCashBalance: -100, minimumCashDate: "2026-07-14" });
    expect(result.months[0]).toMatchObject({ minimumCashBalance: -100, minimumCashDate: "2026-07-14", requiredCash: 100 });
    expect(result.months[1]).toMatchObject({ minimumCashBalance: 100, requiredCash: 0 });
  });

  it.each([
    ["2026-07-14", "2027-07-13", 12],
    ["2026-10-27", "2027-10-26", 13],
    ["2023-03-01", "2024-02-29", 13],
    ["2024-02-29", "2025-02-27", 13],
    ["2026-12-31", "2027-12-30", 13],
  ])("builds the rolling year from %s through %s with partial accounting periods", (start, end, count) => {
    const baseline = createScenarioBaseline(ledger([], 75), [], start);
    const [result] = buildScenarioComparison(baseline, []);
    expect(baseline.endDate).toBe(end);
    expect(result.months).toHaveLength(count);
    expect(result.months[0].startDate).toBe(start);
    expect(result.months.at(-1)?.endDate).toBe(end);
    expect(result.minimumCashDate).toBe(start);
    expect(result.minimumCashBalance).toBe(75);
    expect(result.months.every((item) => item.minimumCashDate === item.startDate && item.finalCashBalance === 75)).toBe(true);
  });

  it("clamps month-end forecasts and never expands past the horizon", () => {
    const baseline = createScenarioBaseline(ledger([recurring({ date: "2023-01-31", occurrenceDay: 31 })]), [], "2023-03-01");
    const [result] = buildScenarioComparison(baseline, []);
    expect(result.projection.rows).toHaveLength(12);
    expect(result.projection.rows.at(-1)?.occurrenceDate).toBe("2024-02-29");
    expect(result.months.at(-1)?.expense).toBe(100);
  });

  it("only exposes eligible recurring fixed expenses and ignores overrides for other entries", () => {
    const good = recurring({ settled: true });
    const excluded = recurring({ id: "excluded", aggregationStatus: "excluded" });
    const review = recurring({ id: "review", aggregationStatus: "review" });
    const variable = recurring({ id: "variable", cadence: "variable" });
    const once = recurring({ id: "once", repeat: "none", date: "2026-07-15" });
    const income = recurring({ id: "income", kind: "income" });
    const ended = recurring({ id: "ended", endDate: "2026-07-13" });
    const loan = recurring({ id: "loan", loan: { principalAmount: 1_000, annualInterestRate: 0, monthlyPaymentAmount: 100 } });
    const legacyLoan = recurring({ id: "legacy-loan", category: "대출" });
    const installment = recurring({ id: "installment", installment: { totalAmount: 1_200, totalMonths: 12 } });
    const future = recurring({ id: "future", date: "2028-01-15" });
    const entries = [good, excluded, review, variable, once, income, ended, loan, legacyLoan, installment, future];
    const baseline = createScenarioBaseline(ledger(entries), [], "2026-07-14");
    expect(getScenarioEntries(baseline).map((item) => item.id)).toEqual([good.id]);
    const [current, alternative] = buildScenarioComparison(baseline, [{ id: "a", name: "해지",
      overrides: entries.map((item) => ({ entryId: item.id, amount: null, effectiveDate: "2026-07-14" })) }]);
    expect(current.projection.summary.cashExpense - alternative.projection.summary.cashExpense).toBe(1_200);
    expect(alternative.projection.rows.some((item) => item.name === good.title && item.id.includes("subscription"))).toBe(false);
    expect(alternative.projection.rows.some((item) => item.id.includes("loan"))).toBe(true);
    expect(alternative.projection.rows.filter((item) => item.id.includes("legacy-loan"))).toHaveLength(12);
    expect(alternative.projection.rows.some((item) => item.id.includes("installment"))).toBe(true);
  });

  it("compares financial inputs independently of capture time, ordering, and operational metadata", () => {
    const state = ledger([recurring(), recurring({ id: "b", amount: 20 })]);
    state.entries[0].syncedAt = new Date("2026-07-13");
    const baseline = createScenarioBaseline(state, [], "2026-07-14", "old");
    state.entries.reverse();
    state.entries[1].syncedAt = new Date("2026-07-14");
    state.budgets["기타"] = 200;
    const current = createScenarioBaseline(state, [], "2026-07-14", "new");
    expect(isScenarioBaselineStale(baseline, current)).toBe(false);
    current.state.entries[0].amount += 1;
    expect(isScenarioBaselineStale(baseline, current)).toBe(true);
    expect(isScenarioBaselineStale(baseline, createScenarioBaseline(state, [], "2026-07-15"))).toBe(true);
    expect(buildScenarioComparison(baseline, [...createDefaultScenarios(), { id: "third", name: "세 번째", overrides: [] }])).toHaveLength(3);
  });

  it("freezes the available-cash exclusions into the baseline and compares every alternative without them", () => {
    const excluded = "ledger-subscription-2026-07-15";
    const state = { ...ledger([recurring()]), cashflowExclusions: [excluded] };
    const baseline = createScenarioBaseline(state, [], "2026-07-14", "saved");
    state.cashflowExclusions.push("ledger-subscription-2026-08-15");

    expect(baseline.state.cashflowExclusions).toEqual([excluded]);
    for (const result of buildScenarioComparison(baseline, createDefaultScenarios())) {
      expect(result.projection.excludedRows.map((row) => row.sourceId)).toEqual([excluded]);
      // Eleven of the twelve monthly charges remain in the comparison year.
      expect(result.projection.summary.finalCashBalance).toBe(1_000 - 11 * 100);
    }
    expect(isScenarioBaselineStale(baseline, createScenarioBaseline(state, [], "2026-07-14"))).toBe(true);
    expect(isScenarioBaselineStale(
      createScenarioBaseline(ledger([recurring()]), [], "2026-07-14"),
      createScenarioBaseline({ ...ledger([recurring()]), cashflowExclusions: [] }, [], "2026-07-14"),
    )).toBe(false);
  });
});
