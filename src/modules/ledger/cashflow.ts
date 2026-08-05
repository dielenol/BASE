import {
  getEntryAggregationStatus,
  getEntryPaymentMethod,
  getOccurrences,
  type EntryPaymentMethod,
  type LedgerState,
} from "@/modules/ledger/domain";

export type AvailableItem = {
  id: string;
  date: string;
  name: string;
  amount: number;
  kind: "income" | "expense";
  paymentMethod: EntryPaymentMethod;
  memo?: string;
};

export type CashflowRow = AvailableItem & {
  source: "ledger" | "manual";
  sourceLabel: string;
  detail: string;
  committedImpact: number;
  cashImpact: number;
};

export type PlannedCashflowRow = CashflowRow & { runningCashBalance: number };

export type CashflowCalendarDay = {
  key: string;
  date: string;
  day: number;
  isPadding: boolean;
  isToday: boolean;
  rowCount: number;
  balance: number;
};

export type CashflowProjection = {
  startDate: string;
  endDate: string;
  rows: PlannedCashflowRow[];
  summary: ReturnType<typeof summarizeCashflow>;
};

export function normalizeAvailableItems(
  items: Array<{
    id: string;
    date: string | null;
    name: string;
    amount: number;
    kind: string | null;
    paymentMethod: string | null;
    memo: string | null;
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
    ...(item.memo ? { memo: item.memo } : {}),
  }));
}

export function buildLedgerCashflowRows(
  state: LedgerState,
  startDate: string,
  endDate: string,
  includeVariableEntries: boolean,
): CashflowRow[] {
  return getOccurrences(state.entries, startDate, endDate)
    .filter((entry) => getEntryAggregationStatus(entry) === "included")
    .filter(
      (entry) =>
        includeVariableEntries ||
        entry.cadence === "fixed" ||
        entry.repeat !== "none" ||
        Boolean(entry.loan),
    )
    .map((entry) => {
      const paymentMethod = getEntryPaymentMethod(entry);
      const kind = entry.kind === "income" ? "income" : "expense";
      const amount = Math.max(0, Math.round(entry.amount));
      return {
        id: `ledger-${entry.sourceId}-${entry.occurrenceDate}`,
        date: entry.occurrenceDate,
        name: entry.title,
        amount,
        kind,
        paymentMethod,
        source: "ledger" as const,
        sourceLabel: entry.loan || entry.category === "대출" ? "대출" : entry.repeat !== "none" || entry.cadence === "fixed" ? "고정" : "원장",
        detail: `${entry.category} · ${entry.account}`,
        committedImpact: kind === "income" ? amount : -amount,
        cashImpact: getCashImpact(kind, amount, paymentMethod),
      };
    });
}

export function buildAvailableCashflowRows(items: AvailableItem[]): CashflowRow[] {
  return items.map((item) => ({
    ...item,
    source: "manual",
    sourceLabel: "수동",
    detail: item.memo || "직접 입력",
    committedImpact: item.kind === "income" ? item.amount : -item.amount,
    cashImpact: getCashImpact(item.kind, item.amount, item.paymentMethod),
  }));
}

export function buildPlannedCashflowRows(
  rows: CashflowRow[],
  openingBalance: number,
): PlannedCashflowRow[] {
  let runningCashBalance = openingBalance;
  return [...rows]
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) ||
        (left.source === right.source ? left.name.localeCompare(right.name, "ko-KR") : left.source === "ledger" ? -1 : 1),
    )
    .map((row) => {
      runningCashBalance += row.cashImpact;
      return { ...row, runningCashBalance };
    });
}

export function buildCashflowProjection({
  state,
  items,
  startDate,
  endDate,
  openingBalance = state.cashReserve,
  includeLedger = true,
  includeVariableEntries = true,
}: {
  state: LedgerState;
  items: AvailableItem[];
  startDate: string;
  endDate: string;
  openingBalance?: number;
  includeLedger?: boolean;
  includeVariableEntries?: boolean;
}): CashflowProjection {
  const normalizedStart = startDate <= endDate ? startDate : endDate;
  const normalizedEnd = startDate <= endDate ? endDate : startDate;
  const manualRows = buildAvailableCashflowRows(
    items.filter((item) => item.date >= normalizedStart && item.date <= normalizedEnd),
  );
  const ledgerRows = includeLedger
    ? buildLedgerCashflowRows(
        state,
        normalizedStart,
        normalizedEnd,
        includeVariableEntries,
      )
    : [];
  const rows = buildPlannedCashflowRows(
    [...ledgerRows, ...manualRows],
    openingBalance,
  );

  return {
    startDate: normalizedStart,
    endDate: normalizedEnd,
    rows,
    summary: summarizeCashflow(rows, openingBalance),
  };
}

export function summarizeCashflow(rows: PlannedCashflowRow[], openingBalance: number) {
  const income = rows.filter((row) => row.kind === "income").reduce((sum, row) => sum + row.amount, 0);
  const cashExpense = rows
    .filter((row) => row.kind === "expense" && row.paymentMethod !== "credit-card")
    .reduce((sum, row) => sum + row.amount, 0);
  const cardExpense = rows
    .filter((row) => row.kind === "expense" && row.paymentMethod === "credit-card")
    .reduce((sum, row) => sum + row.amount, 0);
  return {
    openingBalance,
    income,
    cashExpense,
    cardExpense,
    committedBalance: openingBalance + rows.reduce((sum, row) => sum + row.committedImpact, 0),
    finalCashBalance: rows.at(-1)?.runningCashBalance ?? openingBalance,
  };
}

export function buildCashflowCalendarDays(
  rows: PlannedCashflowRow[],
  startDate: string,
  endDate: string,
  openingBalance: number,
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

  let balance = openingBalance;
  let date = normalizedStart;
  for (let count = 0; date <= normalizedEnd && count < 366; count += 1) {
    const dateRows = rowsByDate.get(date) ?? [];
    balance += dateRows.reduce((sum, row) => sum + row.committedImpact, 0);
    days.push({
      key: date,
      date,
      day: Number(date.slice(8, 10)),
      isPadding: false,
      isToday: date === today,
      rowCount: dateRows.length,
      balance,
    });
    date = addDays(date, 1);
  }

  const endPadding = (7 - (days.length % 7)) % 7;
  for (let index = 0; index < endPadding; index += 1) days.push(paddingDay(`end-${index}`));
  return days;
}

function getCashImpact(
  kind: "income" | "expense",
  amount: number,
  paymentMethod: EntryPaymentMethod,
) {
  if (kind === "income") return amount;
  return paymentMethod === "credit-card" ? 0 : -amount;
}

function paddingDay(key: string): CashflowCalendarDay {
  return { key, date: "", day: 0, isPadding: true, isToday: false, rowCount: 0, balance: 0 };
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
