import { buildCashflowCalendarDays, buildCashflowProjection, type AvailableItem } from "@/modules/ledger/cashflow";
import {
  EMPTY_LEDGER_STATE,
  getAccountingMonthKey,
  getEntryAggregationStatus,
  type LedgerEntry,
  type LedgerState,
} from "@/modules/ledger/domain";
import type { ExpenseScenario, ScenarioBaseline, ScenarioResult } from "@/modules/ledger/scenario-types";

/** Capture only inputs used by projection/reconciliation, never the operational ledger. */
export function createScenarioBaseline(
  state: LedgerState,
  items: AvailableItem[],
  startDate: string,
  capturedAt = new Date().toISOString(),
): ScenarioBaseline {
  return {
    version: 1,
    capturedAt,
    startDate,
    endDate: getRollingYearEnd(startDate),
    openingBalance: state.cashReserve,
    state: copyFinancialState(state),
    items: structuredClone(items),
  };
}

export function getScenarioEntries(baseline: ScenarioBaseline): LedgerEntry[] {
  return baseline.state.entries.filter((entry) => entry.kind === "expense" &&
    entry.cadence === "fixed" && entry.repeat !== "none" &&
    entry.category !== "대출" && !entry.loan && !entry.installment && getEntryAggregationStatus(entry) === "included" &&
    (!entry.endDate || entry.endDate >= baseline.startDate) && entry.date <= baseline.endDate);
}

/** Input row ordering and capture timestamps cannot make a baseline stale. */
export function isScenarioBaselineStale(baseline: ScenarioBaseline, currentBaseline: ScenarioBaseline): boolean {
  return serializeScenarioBaseline(baseline) !== serializeScenarioBaseline(currentBaseline);
}

/** Stable financial inputs shared by staleness checks and server confirmations. */
export function serializeScenarioBaseline(value: ScenarioBaseline): string {
  return canonicalJson({
    version: value.version,
    startDate: value.startDate,
    endDate: value.endDate,
    openingBalance: value.openingBalance,
    state: copyFinancialState(value.state),
    items: value.items,
  });
}

export function createDefaultScenarios(): ExpenseScenario[] {
  return [
    { id: "scenario-a", name: "절감안 A", overrides: [] },
    { id: "scenario-b", name: "절감안 B", overrides: [] },
  ];
}

export function buildScenarioComparison(baseline: ScenarioBaseline, scenarios: ExpenseScenario[]): ScenarioResult[] {
  const alternatives = [
    { id: "baseline", name: "현재 유지", overrides: [] },
    ...scenarios.slice(0, 2),
  ];
  const results = alternatives.map((scenario): ScenarioResult => {
    const projection = buildCashflowProjection({
      state: baseline.state,
      items: baseline.items,
      startDate: baseline.startDate,
      endDate: baseline.endDate,
      openingBalance: baseline.openingBalance,
      recurringOverrides: scenario.overrides,
    });
    const days = buildCashflowCalendarDays(projection.rows, baseline.startDate, baseline.endDate,
      baseline.openingBalance, projection.openingCardOutstanding, baseline.startDate)
      .filter((day) => !day.isPadding);
    const months: ScenarioResult["months"] = [];
    for (const day of days) {
      const month = getAccountingMonthKey(day.date);
      let current = months.at(-1);
      if (!current || current.month !== month) {
        // The first period includes the captured opening balance. Later periods
        // carry cash forward and measure their actual daily closing balances.
        const minimumCashBalance = months.length === 0
          ? Math.min(baseline.openingBalance, day.cashBalance) : day.cashBalance;
        current = { month, startDate: day.date, endDate: day.date,
          minimumCashBalance, minimumCashDate: day.date,
          requiredCash: Math.max(0, -minimumCashBalance), expense: 0, expenseReduction: 0,
          finalCashBalance: day.cashBalance };
        months.push(current);
      }
      current.endDate = day.date;
      current.finalCashBalance = day.cashBalance;
      if (day.cashBalance < current.minimumCashBalance) {
        current.minimumCashBalance = day.cashBalance;
        current.minimumCashDate = day.date;
        current.requiredCash = Math.max(0, -day.cashBalance);
      }
    }
    for (const row of projection.rows) {
      // Card payments settle existing debt; only new charges are consumption.
      if (row.kind !== "expense" || row.eventType === "card-payment") continue;
      const month = months.find((item) => item.month === getAccountingMonthKey(row.date));
      if (month) month.expense += row.amount;
    }
    const minimum = months.reduce((previous, month) =>
      month.minimumCashBalance < previous.minimumCashBalance ? month : previous, months[0]);
    return { id: scenario.id, name: scenario.name, projection, months,
      minimumCashBalance: minimum?.minimumCashBalance ?? baseline.openingBalance,
      minimumCashDate: minimum?.minimumCashDate ?? baseline.startDate,
      expenseReduction: 0, availableBalanceDifference: 0 };
  });
  const current = results[0];
  const currentExpense = current.projection.summary.cashExpense + current.projection.summary.cardExpense;
  for (const result of results) {
    result.expenseReduction = currentExpense - result.projection.summary.cashExpense - result.projection.summary.cardExpense;
    result.availableBalanceDifference = result.projection.summary.finalAvailableBalance - current.projection.summary.finalAvailableBalance;
    for (const month of result.months) {
      month.expenseReduction = (current.months.find((item) => item.month === month.month)?.expense ?? 0) - month.expense;
    }
  }
  return results;
}

function copyFinancialState(state: LedgerState): LedgerState {
  return {
    ...structuredClone(EMPTY_LEDGER_STATE),
    cashReserve: state.cashReserve,
    // Part of the baseline: the comparison must match what the available-cash screen shows.
    cashflowExclusions: [...(state.cashflowExclusions ?? [])].sort(),
    creditCards: state.creditCards.map((card) => ({ id: card.id, name: card.name,
      importAccounts: structuredClone(card.importAccounts ?? []),
      statementClosingDay: card.statementClosingDay, paymentDay: card.paymentDay })),
    entries: state.entries.map((entry) => structuredClone({
      id: entry.id, title: entry.title, amount: entry.amount, kind: entry.kind,
      cadence: entry.cadence, category: entry.category, date: entry.date,
      repeat: entry.repeat, occurrenceDay: entry.occurrenceDay, endDate: entry.endDate,
      account: entry.account, memo: entry.memo, settled: entry.settled,
      paymentMethod: entry.paymentMethod, cardPaymentDay: entry.cardPaymentDay,
      creditCardId: entry.creditCardId, aggregationStatus: getEntryAggregationStatus(entry),
      source: entry.source ?? "manual", canonicalMerchant: entry.canonicalMerchant,
      installment: entry.installment, loan: entry.loan,
      recurringEntryId: entry.recurringEntryId, recurringOccurrenceDate: entry.recurringOccurrenceDate,
      recurringDecision: entry.recurringDecision, skippedOccurrenceDates: entry.skippedOccurrenceDates,
    })),
  };
}

export function getRollingYearEnd(startDate: string) {
  const [year, month, day] = startDate.split("-").map(Number);
  const anniversaryDay = Math.min(day, new Date(Date.UTC(year + 1, month, 0)).getUTCDate());
  const result = new Date(Date.UTC(year + 1, month - 1, anniversaryDay));
  result.setUTCDate(result.getUTCDate() - 1);
  return result.toISOString().slice(0, 10);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).sort().join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined && item !== null)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
