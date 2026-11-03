import {
  DEFAULT_CARD_PAYMENT_DAY,
  getEntryAggregationStatus,
  getEntryCardPaymentDay,
  getEntryCreditCard,
  getCreditCardById,
  getEntryPaymentMethod,
  getOccurrences,
  normalizeCardPaymentDay,
  type EntryPaymentMethod,
  type LedgerState,
} from "@/modules/ledger/domain";
import type { ScenarioOverride } from "@/modules/ledger/scenario-types";

export type AvailableItem = {
  id: string;
  date: string;
  name: string;
  amount: number;
  kind: "income" | "expense";
  paymentMethod: EntryPaymentMethod;
  cardPaymentDay?: number | null;
  creditCardId?: string | null;
  memo?: string;
  status?: "planned" | "linked" | "cancelled";
  linkedEntryId?: string | null;
};

export type CashflowEventType = "transaction" | "card-charge" | "card-payment";

export type CashflowRow = AvailableItem & {
  contractualDate?: string;
  scheduledDate?: string;
  sourceId: string;
  occurrenceDate: string;
  source: "ledger" | "manual";
  sourceLabel: string;
  detail: string;
  eventType: CashflowEventType;
  eventLabel: string;
  displayImpact: number;
  cashImpact: number;
  cardOutstandingImpact: number;
  availableImpact: number;
  creditCardName?: string;
  cardStatementClosingDay?: number;
};

export type PlannedCashflowRow = CashflowRow & {
  runningCashBalance: number;
  runningCardOutstanding: number;
  runningAvailableBalance: number;
};

export type CashflowCalendarDay = {
  key: string;
  date: string;
  day: number;
  isPadding: boolean;
  isToday: boolean;
  rowCount: number;
  cashBalance: number;
  availableBalance: number;
  cardOutstanding: number;
};

export type CashflowProjection = {
  startDate: string;
  endDate: string;
  openingCardOutstanding: number;
  rows: PlannedCashflowRow[];
  summary: ReturnType<typeof summarizeCashflow>;
};

type CashflowSourceItem = AvailableItem & {
  contractualDate?: string;
  scheduledDate?: string;
  source: CashflowRow["source"];
  sourceLabel: string;
  detail: string;
  creditCardName?: string;
  cardStatementClosingDay?: number;
};

export function normalizeAvailableItems(
  items: Array<{
    id: string;
    date: string | null;
    name: string;
    amount: number;
    kind: string | null;
    paymentMethod: string | null;
    cardPaymentDay?: number | null;
    creditCardId?: string | null;
    memo: string | null;
    status?: string;
    linkedEntryId?: string | null;
  }>,
  fallbackDate: string,
): AvailableItem[] {
  return items.map((item) => ({
    id: item.id,
    date: item.date ?? fallbackDate,
    name: item.name,
    amount: Math.max(0, Math.round(item.amount)),
    kind: item.kind === "income" ? "income" : "expense",
    paymentMethod:
      item.paymentMethod === "bank-account" || item.paymentMethod === "credit-card"
        ? item.paymentMethod
        : "cash",
    cardPaymentDay: normalizeCardPaymentDay(item.cardPaymentDay) ?? null,
    creditCardId: item.creditCardId ?? null,
    status: item.status === "linked" || item.status === "cancelled" ? item.status : "planned",
    linkedEntryId: item.linkedEntryId ?? null,
    ...(item.memo ? { memo: item.memo } : {}),
  }));
}

export function buildCashflowProjection({
  state,
  items,
  startDate,
  endDate,
  openingBalance = state.cashReserve,
  includeLedger = true,
  includeVariableEntries = true,
  recurringOverrides = [],
}: {
  state: LedgerState;
  items: AvailableItem[];
  startDate: string;
  endDate: string;
  openingBalance?: number;
  includeLedger?: boolean;
  includeVariableEntries?: boolean;
  recurringOverrides?: readonly ScenarioOverride[];
}): CashflowProjection {
  const normalizedStart = startDate <= endDate ? startDate : endDate;
  const normalizedEnd = startDate <= endDate ? endDate : startDate;
  const sourceItems = [
    ...(includeLedger
      ? buildLedgerSourceItems(
          state,
          addDays(normalizedStart, -62),
          normalizedEnd,
          includeVariableEntries,
          recurringOverrides,
          normalizedStart,
        )
      : []),
    ...items.filter((item) => !item.status || item.status === "planned").map((item) => toManualSourceItem(item, state)),
  ];
  const { rows: cashflowRows, openingCardOutstanding } = buildCashflowEvents(
    sourceItems,
    normalizedStart,
    normalizedEnd,
  );
  const rows = buildPlannedCashflowRows(
    cashflowRows,
    openingBalance,
    openingCardOutstanding,
  );

  return {
    startDate: normalizedStart,
    endDate: normalizedEnd,
    openingCardOutstanding,
    rows,
    summary: summarizeCashflow(rows, openingBalance, openingCardOutstanding),
  };
}

export function buildPlannedCashflowRows(
  rows: CashflowRow[],
  openingBalance: number,
  openingCardOutstanding = 0,
): PlannedCashflowRow[] {
  let runningCashBalance = openingBalance;
  let runningCardOutstanding = openingCardOutstanding;
  return [...rows]
    .sort(compareCashflowRows)
    .map((row) => {
      runningCashBalance += row.cashImpact;
      runningCardOutstanding = Math.max(
        0,
        runningCardOutstanding + row.cardOutstandingImpact,
      );
      return {
        ...row,
        runningCashBalance,
        runningCardOutstanding,
        runningAvailableBalance: runningCashBalance - runningCardOutstanding,
      };
    });
}

export function summarizeCashflow(
  rows: PlannedCashflowRow[],
  openingBalance: number,
  openingCardOutstanding = 0,
) {
  const income = rows
    .filter((row) => row.eventType === "transaction" && row.kind === "income")
    .reduce((sum, row) => sum + row.amount, 0);
  const cashExpense = rows
    .filter((row) => row.eventType === "transaction" && row.kind === "expense")
    .reduce((sum, row) => sum + row.amount, 0);
  const cardExpense = rows
    .filter((row) => row.eventType === "card-charge")
    .reduce((sum, row) => sum + row.amount, 0);
  const cardPayment = rows
    .filter((row) => row.eventType === "card-payment")
    .reduce((sum, row) => sum + row.amount, 0);
  const finalCashBalance = rows.at(-1)?.runningCashBalance ?? openingBalance;
  const finalCardOutstanding = rows.at(-1)?.runningCardOutstanding ?? openingCardOutstanding;
  const dailyCashBalances = getDailyClosingCashBalances(rows, openingBalance);
  const minimum = dailyCashBalances.reduce(
    (current, candidate) => candidate.balance < current.balance ? candidate : current,
    { date: null as string | null, balance: openingBalance },
  );

  return {
    openingBalance,
    openingCardOutstanding,
    income,
    cashExpense,
    cardExpense,
    cardPayment,
    finalCashBalance,
    finalCardOutstanding,
    finalAvailableBalance: finalCashBalance - finalCardOutstanding,
    minimumCashBalance: minimum.balance,
    minimumCashDate: minimum.date,
  };
}

export function buildCashflowCalendarDays(
  rows: PlannedCashflowRow[],
  startDate: string,
  endDate: string,
  openingBalance: number,
  openingCardOutstanding: number,
  today: string,
): CashflowCalendarDay[] {
  const rowsByDate = new Map<string, PlannedCashflowRow[]>();
  for (const row of rows) rowsByDate.set(row.date, [...(rowsByDate.get(row.date) ?? []), row]);
  const days: CashflowCalendarDay[] = [];
  const start = dateKeyToDate(startDate);
  const end = dateKeyToDate(endDate);
  const normalizedStart = start <= end ? startDate : endDate;
  const normalizedEnd = start <= end ? endDate : startDate;

  for (let index = 0; index < dateKeyToDate(normalizedStart).getDay(); index += 1) {
    days.push(paddingDay(`start-${index}`));
  }

  let cashBalance = openingBalance;
  let cardOutstanding = openingCardOutstanding;
  let date = normalizedStart;
  for (let count = 0; date <= normalizedEnd && count < 366; count += 1) {
    const dateRows = rowsByDate.get(date) ?? [];
    cashBalance += dateRows.reduce((sum, row) => sum + row.cashImpact, 0);
    cardOutstanding = Math.max(
      0,
      cardOutstanding + dateRows.reduce((sum, row) => sum + row.cardOutstandingImpact, 0),
    );
    days.push({
      key: date,
      date,
      day: Number(date.slice(8, 10)),
      isPadding: false,
      isToday: date === today,
      rowCount: dateRows.length,
      cashBalance,
      availableBalance: cashBalance - cardOutstanding,
      cardOutstanding,
    });
    date = addDays(date, 1);
  }

  const endPadding = (7 - (days.length % 7)) % 7;
  for (let index = 0; index < endPadding; index += 1) days.push(paddingDay(`end-${index}`));
  return days;
}

export function getCardPaymentDate(
  occurrenceDate: string,
  paymentDay = DEFAULT_CARD_PAYMENT_DAY,
  statementClosingDay?: number,
) {
  const normalizedDay = normalizeCardPaymentDay(paymentDay) ?? DEFAULT_CARD_PAYMENT_DAY;
  const normalizedClosingDay = normalizeCardPaymentDay(statementClosingDay);
  const monthKey = occurrenceDate.slice(0, 7);
  if (normalizedClosingDay) {
    const currentMonthClosingDate = getClampedMonthDate(monthKey, normalizedClosingDay);
    const closingDate = occurrenceDate <= currentMonthClosingDate
      ? currentMonthClosingDate
      : getClampedMonthDate(addMonths(monthKey, 1), normalizedClosingDay);
    const closingMonthKey = closingDate.slice(0, 7);
    const sameMonthPaymentDate = getClampedMonthDate(closingMonthKey, normalizedDay);
    return closingDate < sameMonthPaymentDate
      ? sameMonthPaymentDate
      : getClampedMonthDate(addMonths(closingMonthKey, 1), normalizedDay);
  }
  const currentMonthPaymentDate = getClampedMonthDate(monthKey, normalizedDay);
  return occurrenceDate < currentMonthPaymentDate
    ? currentMonthPaymentDate
    : getClampedMonthDate(addMonths(monthKey, 1), normalizedDay);
}

function buildLedgerSourceItems(
  state: LedgerState,
  startDate: string,
  endDate: string,
  includeVariableEntries: boolean,
  recurringOverrides: readonly ScenarioOverride[],
  projectionStartDate: string,
): CashflowSourceItem[] {
  return getOccurrences(state.entries, startDate, endDate, state.creditCards)
    .filter((entry) => getEntryAggregationStatus(entry) === "included")
    .filter(
      (entry) =>
        includeVariableEntries ||
        entry.cadence === "fixed" ||
        entry.repeat !== "none" ||
        Boolean(entry.loan) ||
        // An instalment is a committed future charge like a loan, not variable spending.
        Boolean(entry.installment),
    )
    .flatMap((occurrence) => {
      // Reconciliation runs first: matched real transactions and historical card
      // charges retain their original amounts and payment obligations.
      const override = occurrence.kind === "expense" && occurrence.cadence === "fixed" &&
        occurrence.repeat !== "none" && occurrence.category !== "대출" && !occurrence.loan && !occurrence.installment &&
        !occurrence.recurringMatch && occurrence.occurrenceDate >= projectionStartDate
        ? recurringOverrides
            .filter((item) => item.entryId === occurrence.sourceId &&
              item.effectiveDate <= occurrence.occurrenceDate &&
              (item.amount === null || (Number.isSafeInteger(item.amount) && item.amount >= 0 && item.amount <= 2_147_483_647)))
            .reduce<ScenarioOverride | undefined>((latest, item) =>
              !latest || item.effectiveDate >= latest.effectiveDate ? item : latest, undefined)
        : undefined;
      if (override?.amount === null) return [];
      const entry = override && override.amount !== null ? { ...occurrence, amount: override.amount } : occurrence;
      const creditCard = getEntryCreditCard(entry, state.creditCards);
      return [{
        id: `ledger-${entry.sourceId}-${entry.occurrenceDate}`,
        date: entry.occurrenceDate,
        contractualDate: entry.contractualDate,
        scheduledDate: entry.scheduledDate,
        name: entry.title,
        amount: Math.max(0, Math.round(entry.amount)),
        kind: entry.kind === "income" ? "income" : "expense",
        paymentMethod: getEntryPaymentMethod(entry),
        cardPaymentDay: getEntryCardPaymentDay(entry, state.creditCards),
        creditCardId: creditCard?.id ?? null,
        ...(creditCard
          ? {
              creditCardName: creditCard.name,
              cardStatementClosingDay: creditCard.statementClosingDay,
            }
          : {}),
        ...(entry.memo ? { memo: entry.memo } : {}),
        source: "ledger" as const,
        sourceLabel:
          entry.loan || entry.category === "대출"
            ? "대출"
            : entry.repeat !== "none" || entry.cadence === "fixed"
              ? "고정"
              : "원장",
        detail: `${entry.category} · ${entry.account}`,
      }];
    });
}

function toManualSourceItem(item: AvailableItem, state: LedgerState): CashflowSourceItem {
  const creditCard = getCreditCardById(state.creditCards, item.creditCardId);
  return {
    ...item,
    ...(creditCard
      ? {
          cardPaymentDay: creditCard.paymentDay,
          creditCardName: creditCard.name,
          cardStatementClosingDay: creditCard.statementClosingDay,
        }
      : {}),
    source: "manual",
    sourceLabel: "수동",
    detail: item.memo || "직접 입력",
  };
}

function buildCashflowEvents(
  items: CashflowSourceItem[],
  startDate: string,
  endDate: string,
) {
  const rows: CashflowRow[] = [];
  let openingCardOutstanding = 0;

  for (const item of items) {
    const signedAmount = item.kind === "income" ? item.amount : -item.amount;
    const isCardExpense = item.kind === "expense" && item.paymentMethod === "credit-card";
    if (!isCardExpense) {
      if (between(item.date, startDate, endDate)) {
        rows.push({
          ...item,
          sourceId: item.id,
          occurrenceDate: item.date,
          eventType: "transaction",
          eventLabel: item.kind === "income" ? "현금 유입" : "현금 지출",
          displayImpact: signedAmount,
          cashImpact: signedAmount,
          cardOutstandingImpact: 0,
          availableImpact: signedAmount,
        });
      }
      continue;
    }

    const cardPaymentDay = normalizeCardPaymentDay(item.cardPaymentDay) ?? DEFAULT_CARD_PAYMENT_DAY;
    const paymentDate = getCardPaymentDate(
      item.date,
      cardPaymentDay,
      item.cardStatementClosingDay,
    );
    if (item.date < startDate && paymentDate >= startDate) {
      openingCardOutstanding += item.amount;
    }
    if (between(item.date, startDate, endDate)) {
      rows.push({
        ...item,
        id: `${item.id}-charge`,
        sourceId: item.id,
        occurrenceDate: item.date,
        cardPaymentDay,
        eventType: "card-charge",
        eventLabel: "카드 사용",
        displayImpact: -item.amount,
        cashImpact: 0,
        cardOutstandingImpact: item.amount,
        availableImpact: -item.amount,
      });
    }
    if (between(paymentDate, startDate, endDate)) {
      rows.push({
        ...item,
        id: `${item.id}-payment`,
        sourceId: item.id,
        date: paymentDate,
        occurrenceDate: item.date,
        cardPaymentDay,
        eventType: "card-payment",
        eventLabel: "카드 결제",
        displayImpact: -item.amount,
        cashImpact: -item.amount,
        cardOutstandingImpact: -item.amount,
        availableImpact: 0,
        detail: `${item.date} 사용 · ${item.detail}`,
      });
    }
  }

  return { rows, openingCardOutstanding };
}

function compareCashflowRows(left: CashflowRow, right: CashflowRow) {
  return left.date.localeCompare(right.date) ||
    getEventOrder(left.eventType) - getEventOrder(right.eventType) ||
    left.name.localeCompare(right.name, "ko-KR") ||
    left.id.localeCompare(right.id);
}

function getEventOrder(eventType: CashflowEventType) {
  if (eventType === "card-payment") return 0;
  if (eventType === "transaction") return 1;
  return 2;
}

function getDailyClosingCashBalances(rows: PlannedCashflowRow[], openingBalance: number) {
  const impacts = new Map<string, number>();
  for (const row of rows) impacts.set(row.date, (impacts.get(row.date) ?? 0) + row.cashImpact);
  let balance = openingBalance;
  return [...impacts.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, impact]) => {
      balance += impact;
      return { date, balance };
    });
}

function paddingDay(key: string): CashflowCalendarDay {
  return {
    key,
    date: "",
    day: 0,
    isPadding: true,
    isToday: false,
    rowCount: 0,
    cashBalance: 0,
    availableBalance: 0,
    cardOutstanding: 0,
  };
}

function getClampedMonthDate(monthKey: string, day: number) {
  const [year, month] = parseMonthKey(monthKey);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthKey}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

function addMonths(monthKey: string, amount: number) {
  const [year, month] = parseMonthKey(monthKey);
  const result = new Date(year, month - 1 + amount, 1);
  return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, "0")}`;
}

function addDays(date: string, amount: number) {
  const source = dateKeyToDate(date);
  source.setDate(source.getDate() + amount);
  return `${source.getFullYear()}-${String(source.getMonth() + 1).padStart(2, "0")}-${String(source.getDate()).padStart(2, "0")}`;
}

function dateKeyToDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function parseMonthKey(monthKey: string): [number, number] {
  const [year, month] = monthKey.split("-").map(Number);
  return [year, month];
}

function between(value: string, start: string, end: string) {
  return value >= start && value <= end;
}
