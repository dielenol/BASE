import {
  getEntryAggregationStatus,
  getEntryCreditCard,
  getEntryPaymentMethod,
  getLedgerReconciliation,
  getRawOccurrences,
  type CreditCard,
  type LedgerEntry,
  type LedgerState,
} from "@/modules/ledger/domain";
import { recurringOccurrenceKey } from "@/modules/ledger/recurring-reconciliation";

export type CardMonthlySummary = {
  card: CreditCard | null;
  fixedEntries: LedgerEntry[];
  fixedAmount: number;
  actualEntries: LedgerEntry[];
  actualAmount: number;
  actualCount: number;
  remainingFixedAmount: number;
  targetAmount: number | null;
  targetRemaining: number | null;
};

export type CreditCardMonthlySummary = {
  monthKey: string;
  startDate: string;
  endDate: string;
  asOfDate: string;
  cards: CardMonthlySummary[];
  unlinked: CardMonthlySummary;
};

export type ImportedCardGroup = {
  account: string;
  count: number;
  lastDate: string;
  creditCardId: string | null;
  conflictingCount: number;
};

function getCalendarMonthEnd(monthKey: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
    throw new RangeError("월은 YYYY-MM 형식이어야 합니다.");
  }
  const [year, month] = monthKey.split("-").map(Number);
  const isLeapYear = year % 400 === 0 || (year % 4 === 0 && year % 100 !== 0);
  const days = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return `${monthKey}-${days[month - 1]}`;
}

function createSummary(card: CreditCard | null): CardMonthlySummary {
  return {
    card,
    fixedEntries: [],
    fixedAmount: 0,
    actualEntries: [],
    actualAmount: 0,
    actualCount: 0,
    remainingFixedAmount: 0,
    targetAmount: card?.monthlyTargetAmount ?? null,
    targetRemaining: card?.monthlyTargetAmount ?? null,
  };
}

function isIncludedCardExpense(entry: LedgerEntry) {
  return entry.kind === "expense" && !entry.loan &&
    getEntryPaymentMethod(entry) === "credit-card" &&
    getEntryAggregationStatus(entry) === "included";
}

/** Calendar-month approvals and recurring commitments, independent of the ledger's 14th–13th period. */
export function buildCreditCardMonthlySummary(
  state: Pick<LedgerState, "entries" | "creditCards">,
  calendarMonth: string,
  today: string,
): CreditCardMonthlySummary {
  const startDate = `${calendarMonth}-01`;
  const endDate = getCalendarMonthEnd(calendarMonth);
  const asOfDate = today < endDate ? today : endDate;
  const cards = state.creditCards.map(createSummary);
  const unlinked = createSummary(null);
  const summariesByCardId = new Map(cards.map((summary) => [summary.card!.id, summary]));
  const summaryFor = (entry: LedgerEntry) => {
    const card = getEntryCreditCard(entry, state.creditCards);
    return card ? summariesByCardId.get(card.id)! : unlinked;
  };

  // Imported records can be marked unsettled too. Only confirmed transactions through
  // today may satisfy a commitment; future approvals must not hide its remaining amount.
  const reconciliation = getLedgerReconciliation(
    state.entries.filter((entry) => entry.repeat !== "none" || (entry.settled && entry.date <= today)),
    startDate,
    endDate,
    state.creditCards,
  );
  const matchedSchedules = new Set(reconciliation.matches.map(({ scheduled }) => recurringOccurrenceKey(scheduled)));
  const reconciledActuals = new Map(reconciliation.occurrences
    .filter((entry) => entry.repeat === "none")
    .map((entry) => [entry.sourceId, entry]));

  const fixedEntries = state.entries.filter((entry) => isIncludedCardExpense(entry) &&
    entry.cadence === "fixed" && entry.repeat !== "none");
  const fixedEntriesById = new Map(fixedEntries.map((entry) => [entry.id, entry]));
  const addedFixedEntries = new Set<string>();
  for (const occurrence of getRawOccurrences(fixedEntries, startDate, endDate, state.creditCards)) {
    const summary = summaryFor(occurrence);
    summary.fixedAmount += occurrence.amount;
    if (!matchedSchedules.has(recurringOccurrenceKey(occurrence))) {
      summary.remainingFixedAmount += occurrence.amount;
    }
    if (!addedFixedEntries.has(occurrence.sourceId)) {
      summary.fixedEntries.push(fixedEntriesById.get(occurrence.sourceId)!);
      addedFixedEntries.add(occurrence.sourceId);
    }
  }

  for (const entry of state.entries) {
    if (!isIncludedCardExpense(entry) || entry.repeat !== "none" || !entry.settled ||
      entry.date < startDate || entry.date > asOfDate) continue;
    const resolved = reconciledActuals.get(entry.id) ?? entry;
    const summary = summaryFor(resolved);
    // Keep approval identity/date and count the original installment purchase only once.
    const amount = entry.installment?.totalAmount ?? entry.amount;
    summary.actualEntries.push({
      ...entry,
      amount,
      creditCardId: summary.card?.id ?? null,
    });
    summary.actualAmount += amount;
    summary.actualCount += 1;
  }

  for (const summary of [...cards, unlinked]) {
    summary.fixedEntries.sort((left, right) => left.title.localeCompare(right.title, "ko") || left.id.localeCompare(right.id));
    summary.actualEntries.sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id));
    summary.targetRemaining = summary.targetAmount === null ? null : Math.max(0, summary.targetAmount - summary.actualAmount);
  }
  return { monthKey: calendarMonth, startDate, endDate, asOfDate, cards, unlinked };
}

/** A transaction's explicit card choice never establishes a permanent statement-account mapping. */
export function buildImportedCardGroups(
  entries: readonly LedgerEntry[],
  cards: readonly CreditCard[],
): ImportedCardGroup[] {
  const groups = new Map<string, ImportedCardGroup>();
  function getGroup(account: string) {
    if (!/^현대카드 [0-9*]{4}(?:-[0-9*]{4}){3}$/.test(account) ||
      !account.includes("*") || !/[0-9]/.test(account)) return null;
    let group = groups.get(account);
    if (!group) {
      const mappedCards = cards.filter((card) => card.importAccounts?.includes(account));
      group = {
        account,
        count: 0,
        lastDate: "",
        creditCardId: mappedCards.length === 1 ? mappedCards[0].id : null,
        conflictingCount: 0,
      };
      groups.set(account, group);
    }
    return group;
  }
  // A saved mapping must remain visible and removable after its last approval is deleted.
  for (const card of cards) {
    for (const account of card.importAccounts ?? []) getGroup(account);
  }
  for (const entry of entries) {
    if (entry.source !== "hyundai-card") continue;
    const group = getGroup(entry.account);
    if (!group) continue;
    group.count += 1;
    if (entry.date > group.lastDate) group.lastDate = entry.date;
    if (group.creditCardId && (entry.paymentMethod !== "credit-card" || entry.cardPaymentDay != null ||
      (entry.creditCardId && entry.creditCardId !== group.creditCardId))) {
      group.conflictingCount += 1;
    }
  }
  return [...groups.values()].sort((left, right) => right.lastDate.localeCompare(left.lastDate) || left.account.localeCompare(right.account));
}
