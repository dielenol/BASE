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

/** A charge is paid at most two statement cycles later, so earlier charges cannot be outstanding. */
const CARD_LOOKBACK_DAYS = 62;

/**
 * What a ledger occurrence is to the projection. Every occurrence has exactly one kind, so the
 * kinds can be switched on and off without one switch silently overriding another:
 * a subscription charged to a card is `fixed`, and `card` holds only ordinary card spending.
 */
export const LEDGER_CASHFLOW_KINDS = ["fixed", "loan", "card", "one-off"] as const;
export type LedgerCashflowKind = (typeof LEDGER_CASHFLOW_KINDS)[number];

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
  /** Statement account of a card charge that is not linked to a registered card. */
  cardAccount?: string;
  /** Every saved key that keeps this ledger occurrence out of the projection. */
  exclusionKeys?: string[];
  /** Absent on manual plans. */
  ledgerKind?: LedgerCashflowKind;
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
  /** Ledger occurrences the user removed from this projection; they never affect a balance. */
  excludedRows: CashflowRow[];
  /**
   * Card payments due after the horizon. They are the card balance still unpaid on the last
   * day, so they lower available cash although no row inside the horizon shows them.
   */
  pendingCardPayments: CashflowRow[];
  excludedPendingCardPayments: CashflowRow[];
  summary: ReturnType<typeof summarizeCashflow>;
};

export type CashflowTableRowLine = {
  type: "row";
  key: string;
  row: CashflowRow | PlannedCashflowRow;
  excluded: boolean;
};

/** One statement payment: every charge of one card that is withdrawn on the same day. */
export type CashflowCardPaymentGroupLine = {
  type: "card-payment-group";
  key: string;
  date: string;
  creditCardName?: string;
  cardStatementClosingDay?: number;
  cardAccount?: string;
  cardPaymentDay: number;
  /** Charge dates this statement bills; unknown for a card without a registered closing day. */
  usagePeriod: { startDate: string; endDate: string } | null;
  children: CashflowTableRowLine[];
  includedAmount: number;
  excludedAmount: number;
  excludedCount: number;
  /** Null when no charge of the statement is paid inside the horizon. */
  runningCashBalance: number | null;
  runningAvailableBalance: number | null;
};

export type CashflowTableLine = CashflowTableRowLine | CashflowCardPaymentGroupLine;

export const CASHFLOW_EXCLUSION_LIMIT = 2_000;
/** Only a horizon moved more than a year into the past can still show an occurrence this old. */
export const CASHFLOW_EXCLUSION_RETENTION_DAYS = 430;
const CASHFLOW_EXCLUSION_KEY_MAX_LENGTH = 500;
const CASHFLOW_EXCLUSION_KEY_PATTERN = /^ledger-.+-(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))$/;

/** Identifies one ledger occurrence in the projection; also the persisted exclusion key. */
export function getLedgerCashflowSourceId(entryId: string, occurrenceDate: string) {
  return `ledger-${entryId}-${occurrenceDate}`;
}

export function isCashflowExclusionKey(value: unknown): value is string {
  return typeof value === "string" && value.length <= CASHFLOW_EXCLUSION_KEY_MAX_LENGTH &&
    CASHFLOW_EXCLUSION_KEY_PATTERN.test(value);
}

export function normalizeCashflowExclusions(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter(isCashflowExclusionKey))].sort() : [];
}

/** False for an occurrence so old that the next saved change would drop its exclusion again. */
export function isCashflowExclusionRetained(key: string, today: string) {
  const occurrenceDate = key.match(CASHFLOW_EXCLUSION_KEY_PATTERN)?.[1];
  return occurrenceDate !== undefined && occurrenceDate >= addDays(today, -CASHFLOW_EXCLUSION_RETENTION_DAYS);
}

/** Exclusions only change the projection. Stale occurrences are dropped to keep the list bounded. */
export function applyCashflowExclusionChange(
  current: readonly string[],
  change: { add?: readonly string[]; remove?: readonly string[] },
  today: string,
): string[] {
  const next = new Set(current.filter(isCashflowExclusionKey));
  for (const key of change.remove ?? []) next.delete(key);
  for (const key of change.add ?? []) if (isCashflowExclusionKey(key)) next.add(key);
  return [...next].filter((key) => isCashflowExclusionRetained(key, today)).sort();
}

/**
 * The saved change that includes or excludes these rows. Manual plans are skipped: they are
 * resolved or cancelled on their own. Including removes every key that holds a row out,
 * because a matched real transaction is also held out by the key of its schedule.
 */
export function getCashflowExclusionChange(
  rows: readonly Pick<CashflowRow, "source" | "sourceId" | "exclusionKeys">[],
  included: boolean,
): { add: string[]; remove: string[] } {
  const ledgerRows = rows.filter((row) => row.source === "ledger");
  return included
    ? { add: [], remove: [...new Set(ledgerRows.flatMap((row) => row.exclusionKeys ?? [row.sourceId]))] }
    : { add: [...new Set(ledgerRows.map((row) => row.sourceId))], remove: [] };
}

type CashflowSourceItem = AvailableItem & {
  contractualDate?: string;
  scheduledDate?: string;
  source: CashflowRow["source"];
  sourceLabel: string;
  detail: string;
  creditCardName?: string;
  cardStatementClosingDay?: number;
  cardAccount?: string;
  exclusionKeys?: string[];
  ledgerKind?: LedgerCashflowKind;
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
  includedLedgerKinds = LEDGER_CASHFLOW_KINDS,
  recurringOverrides = [],
  excludedSourceIds = state.cashflowExclusions ?? [],
}: {
  state: LedgerState;
  items: AvailableItem[];
  startDate: string;
  endDate: string;
  openingBalance?: number;
  includeLedger?: boolean;
  includeVariableEntries?: boolean;
  /** A what-if filter of the screen; unlike an exclusion it is never saved. */
  includedLedgerKinds?: readonly LedgerCashflowKind[];
  recurringOverrides?: readonly ScenarioOverride[];
  /** Defaults to the saved exclusions so every consumer of a ledger state agrees. */
  excludedSourceIds?: readonly string[];
}): CashflowProjection {
  const normalizedStart = startDate <= endDate ? startDate : endDate;
  const normalizedEnd = startDate <= endDate ? endDate : startDate;
  const ledgerItems = includeLedger
    ? buildLedgerSourceItems(
        state,
        addDays(normalizedStart, -CARD_LOOKBACK_DAYS),
        normalizedEnd,
        includeVariableEntries,
        recurringOverrides,
        normalizedStart,
      ).filter((item) => item.ledgerKind !== undefined && includedLedgerKinds.includes(item.ledgerKind))
    : [];
  const excluded = new Set(excludedSourceIds);
  const isExcluded = (item: CashflowSourceItem) => (item.exclusionKeys ?? [item.id]).some((key) => excluded.has(key));
  const sourceItems = [
    ...ledgerItems.filter((item) => !isExcluded(item)),
    ...items.filter((item) => !item.status || item.status === "planned").map((item) => toManualSourceItem(item, state)),
  ];
  const included = buildCashflowEvents(sourceItems, normalizedStart, normalizedEnd);
  const { openingCardOutstanding } = included;
  const rows = buildPlannedCashflowRows(
    included.rows,
    openingBalance,
    openingCardOutstanding,
  );
  const excludedEvents = buildCashflowEvents(ledgerItems.filter(isExcluded), normalizedStart, normalizedEnd);

  return {
    startDate: normalizedStart,
    endDate: normalizedEnd,
    openingCardOutstanding,
    rows,
    excludedRows: excludedEvents.rows.sort(compareCashflowRows),
    pendingCardPayments: included.pendingCardPayments.sort(compareCashflowRows),
    excludedPendingCardPayments: excludedEvents.pendingCardPayments.sort(compareCashflowRows),
    summary: summarizeCashflow(rows, openingBalance, openingCardOutstanding),
  };
}

/**
 * Display order of the calculation table. Payments of one card on one day collapse into a
 * single line; excluded occurrences stay visible in place so they can be included again.
 */
export function buildCashflowTableLines(
  rows: readonly (CashflowRow | PlannedCashflowRow)[],
  excludedRows: readonly CashflowRow[],
): CashflowTableLine[] {
  // A statement of a single charge reads better as that charge's own row.
  return groupCardPayments(rows, excludedRows).map((line) =>
    line.type === "card-payment-group" && line.children.length === 1 ? line.children[0] : line);
}

/** Every card statement in these rows, including one that holds a single charge. */
export function buildCardStatements(
  rows: readonly (CashflowRow | PlannedCashflowRow)[],
  excludedRows: readonly CashflowRow[],
): CashflowCardPaymentGroupLine[] {
  return groupCardPayments(rows, excludedRows)
    .filter((line): line is CashflowCardPaymentGroupLine => line.type === "card-payment-group");
}

/**
 * The charge dates a statement bills: from the day after the previous closing day to its own
 * closing day. A card closing on the 13th and paid on the 25th bills the 14th to the 13th.
 *
 * Only the latest cycle is returned. When the closing and payment days are both 28 or later
 * (28/29 up to 30/31), a short month can put two cycles on one payment date; no real card is
 * set up that way, so the earlier cycle is left out of the label.
 */
export function getCardStatementPeriod(paymentDate: string, paymentDay: number, statementClosingDay: number) {
  const paymentMonth = paymentDate.slice(0, 7);
  // The closing day is in the payment month or, when it is not before the payment day, earlier.
  for (let monthsBack = 0; monthsBack <= 2; monthsBack += 1) {
    const closingDate = getClampedMonthDate(addMonths(paymentMonth, -monthsBack), statementClosingDay);
    if (getCardPaymentDate(closingDate, paymentDay, statementClosingDay) !== paymentDate) continue;
    const previousClosingDate = getClampedMonthDate(addMonths(closingDate.slice(0, 7), -1), statementClosingDay);
    return { startDate: addDays(previousClosingDate, 1), endDate: closingDate };
  }
  return null;
}

function groupCardPayments(
  rows: readonly (CashflowRow | PlannedCashflowRow)[],
  excludedRows: readonly CashflowRow[],
): CashflowTableLine[] {
  const merged: CashflowTableRowLine[] = [
    ...rows.map((row) => ({ type: "row" as const, key: row.id, row, excluded: false })),
    ...excludedRows.map((row) => ({ type: "row" as const, key: row.id, row, excluded: true })),
  ].sort((left, right) => compareCashflowRows(left.row, right.row));
  const lines: CashflowTableLine[] = [];

  for (let index = 0; index < merged.length;) {
    const first = merged[index];
    if (first.row.eventType !== "card-payment") {
      lines.push(first);
      index += 1;
      continue;
    }
    const groupKey = getCardPaymentGroupKey(first.row);
    let end = index + 1;
    while (end < merged.length && merged[end].row.eventType === "card-payment" &&
      merged[end].row.date === first.row.date && getCardPaymentGroupKey(merged[end].row) === groupKey) end += 1;
    const children = merged.slice(index, end);
    index = end;
    const included = children.filter((child) => !child.excluded);
    const excludedChildren = children.filter((child) => child.excluded);
    const lastIncluded = included.at(-1)?.row;
    const closing = lastIncluded && isPlannedCashflowRow(lastIncluded) ? lastIncluded : null;
    const cardPaymentDay = normalizeCardPaymentDay(first.row.cardPaymentDay) ?? DEFAULT_CARD_PAYMENT_DAY;
    lines.push({
      type: "card-payment-group",
      key: `card-payment-group:${first.row.date}:${groupKey}`,
      date: first.row.date,
      creditCardName: first.row.creditCardName,
      cardStatementClosingDay: first.row.cardStatementClosingDay,
      cardAccount: first.row.cardAccount,
      cardPaymentDay,
      usagePeriod: first.row.cardStatementClosingDay
        ? getCardStatementPeriod(first.row.date, cardPaymentDay, first.row.cardStatementClosingDay)
        : null,
      children,
      includedAmount: included.reduce((sum, child) => sum + child.row.amount, 0),
      excludedAmount: excludedChildren.reduce((sum, child) => sum + child.row.amount, 0),
      excludedCount: excludedChildren.length,
      runningCashBalance: closing?.runningCashBalance ?? null,
      runningAvailableBalance: closing?.runningAvailableBalance ?? null,
    });
  }
  return lines;
}

/** `null` when the statement holds nothing that can be excluded. */
export function getCardPaymentGroupInclusion(
  line: CashflowCardPaymentGroupLine,
): boolean | "indeterminate" | null {
  const ledgerChildren = line.children.filter((child) => child.row.source === "ledger");
  if (ledgerChildren.length === 0) return null;
  const excludedCount = ledgerChildren.filter((child) => child.excluded).length;
  if (excludedCount === 0) return true;
  return excludedCount === ledgerChildren.length ? false : "indeterminate";
}

export function isPlannedCashflowRow(row: CashflowRow | PlannedCashflowRow): row is PlannedCashflowRow {
  return "runningCashBalance" in row;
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
  const entriesById = new Map(state.entries.map((entry) => [entry.id, entry]));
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
      const id = getLedgerCashflowSourceId(entry.sourceId, entry.occurrenceDate);
      const paymentMethod = getEntryPaymentMethod(entry);
      // A real transaction matched to a schedule stands in for that occurrence, so it keeps the
      // schedule's kind: a loan payment stays a loan payment whatever its own category says.
      const schedule = entry.recurringSourceId ? entriesById.get(entry.recurringSourceId) : undefined;
      const isLoan = Boolean(entry.loanPrepaymentId) ||
        [entry, schedule].some((item) => item !== undefined && (Boolean(item.loan) || item.category === "대출"));
      const isFixed = schedule !== undefined || entry.repeat !== "none" || entry.cadence === "fixed";
      // A refund entered on a card is money in on its own day, not card spending.
      const ledgerKind: LedgerCashflowKind = isLoan ? "loan" : isFixed ? "fixed"
        : paymentMethod === "credit-card" && entry.kind !== "income" ? "card" : "one-off";
      return [{
        id,
        ledgerKind,
        // A real transaction matched to a schedule replaces that occurrence. An exclusion saved
        // for the scheduled occurrence must keep holding, not lapse when the statement is synced.
        exclusionKeys: entry.recurringSourceId && entry.scheduledDate
          ? [id, getLedgerCashflowSourceId(entry.recurringSourceId, entry.scheduledDate)]
          : [id],
        date: entry.occurrenceDate,
        contractualDate: entry.contractualDate,
        scheduledDate: entry.scheduledDate,
        name: entry.title,
        amount: Math.max(0, Math.round(entry.amount)),
        kind: entry.kind === "income" ? "income" : "expense",
        paymentMethod,
        cardPaymentDay: getEntryCardPaymentDay(entry, state.creditCards),
        creditCardId: creditCard?.id ?? null,
        ...(creditCard
          ? {
              creditCardName: creditCard.name,
              cardStatementClosingDay: creditCard.statementClosingDay,
            }
          : paymentMethod === "credit-card" ? { cardAccount: entry.account } : {}),
        ...(entry.memo ? { memo: entry.memo } : {}),
        source: "ledger" as const,
        sourceLabel: ledgerKind === "loan" ? "대출" : ledgerKind === "fixed" ? "고정" : "원장",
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
  const pendingCardPayments: CashflowRow[] = [];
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
    const payment: CashflowRow = {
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
    };
    if (between(paymentDate, startDate, endDate)) rows.push(payment);
    // Charged by the last day but paid later: unpaid at the end of the horizon.
    else if (item.date <= endDate && paymentDate > endDate) pendingCardPayments.push(payment);
  }

  return { rows, openingCardOutstanding, pendingCardPayments };
}

function compareCashflowRows(left: CashflowRow, right: CashflowRow) {
  return left.date.localeCompare(right.date) ||
    getEventOrder(left.eventType) - getEventOrder(right.eventType) ||
    // Equal event order means both are payments: keep one card's statement adjacent.
    (left.eventType === "card-payment"
      ? getCardPaymentGroupKey(left).localeCompare(getCardPaymentGroupKey(right))
      : 0) ||
    left.name.localeCompare(right.name, "ko-KR") ||
    left.id.localeCompare(right.id);
}

function getCardPaymentGroupKey(row: CashflowRow) {
  if (row.creditCardId) return `card:${row.creditCardId}`;
  // Two unregistered cards that share a payment day are still two statements.
  const day = `day:${normalizeCardPaymentDay(row.cardPaymentDay) ?? DEFAULT_CARD_PAYMENT_DAY}`;
  return row.cardAccount ? `${day}:${row.cardAccount}` : day;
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
