import type { LedgerOccurrence } from "@/modules/ledger/domain";

export const RECURRING_MATCH_WINDOW_DAYS = 7;

export type RecurringMatch = {
  scheduled: LedgerOccurrence;
  actual: LedgerOccurrence;
  automatic: boolean;
};

export type RecurringReview = {
  scheduled: LedgerOccurrence;
  candidates: LedgerOccurrence[];
};

export function recurringOccurrenceKey(entry: LedgerOccurrence) {
  return `${entry.sourceId}:${entry.occurrenceDate}`;
}

function merchantName(entry: LedgerOccurrence) {
  return (entry.canonicalMerchant || entry.title)
    .normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

function paymentMethod(entry: LedgerOccurrence) {
  return entry.paymentMethod ?? (entry.source === "hyundai-card"
    ? "credit-card" : entry.source === "kb-bank" ? "bank-account" : undefined);
}

export function canLinkRecurringOccurrence(scheduled: LedgerOccurrence, actual: LedgerOccurrence) {
  return scheduled.repeat !== "none" && actual.repeat === "none" &&
    !scheduled.loanPrepaymentId && !actual.loanPrepaymentId &&
    !actual.loan && !actual.installment && scheduled.sourceId !== actual.sourceId &&
    (actual.source === "hyundai-card" || actual.source === "kb-bank" || actual.settled) &&
    scheduled.kind === actual.kind &&
    (scheduled.aggregationStatus ?? "included") === "included" &&
    (actual.aggregationStatus ?? "included") === "included" &&
    (!paymentMethod(scheduled) || !paymentMethod(actual) || paymentMethod(scheduled) === paymentMethod(actual)) &&
    (!scheduled.creditCardId || !actual.creditCardId || scheduled.creditCardId === actual.creditCardId) &&
    Math.abs(Date.parse(scheduled.occurrenceDate) - Date.parse(actual.occurrenceDate)) <= RECURRING_MATCH_WINDOW_DAYS * 86_400_000;
}

function isSeparate(scheduled: LedgerOccurrence, actual: LedgerOccurrence) {
  return actual.recurringDecision === "separate" && actual.recurringEntryId === scheduled.sourceId &&
    actual.recurringOccurrenceDate === scheduled.occurrenceDate;
}

/** Match one real transaction to one scheduled occurrence; never discard source records. */
export function reconcileRecurringOccurrences(occurrences: LedgerOccurrence[]) {
  const schedules = occurrences.filter((entry) => entry.repeat !== "none");
  const actuals = occurrences.filter((entry) => entry.repeat === "none" && !entry.loan && !entry.installment && !entry.loanPrepaymentId);
  const matches: RecurringMatch[] = [];
  const matchedSchedules = new Set<string>();
  const matchedActuals = new Set<string>();
  function match(scheduled: LedgerOccurrence, actual: LedgerOccurrence, automatic: boolean) {
    matchedSchedules.add(recurringOccurrenceKey(scheduled));
    matchedActuals.add(actual.sourceId);
    matches.push({ scheduled, actual, automatic });
  }

  // Explicit decisions take precedence, including a deliberate choice to keep both.
  for (const actual of actuals) {
    if (actual.recurringDecision !== "matched") continue;
    const scheduled = schedules.find((item) => item.sourceId === actual.recurringEntryId &&
      item.occurrenceDate === actual.recurringOccurrenceDate);
    if (scheduled && !matchedSchedules.has(recurringOccurrenceKey(scheduled)) &&
      canLinkRecurringOccurrence(scheduled, actual)) match(scheduled, actual, false);
  }

  const exactPairs = schedules.filter((item) => !matchedSchedules.has(recurringOccurrenceKey(item)))
    .flatMap((scheduled) => actuals.filter((actual) => !matchedActuals.has(actual.sourceId) &&
      actual.recurringDecision !== "matched" && !isSeparate(scheduled, actual) &&
      canLinkRecurringOccurrence(scheduled, actual) &&
      !!paymentMethod(scheduled) && paymentMethod(scheduled) === paymentMethod(actual) &&
      scheduled.occurrenceDate === actual.occurrenceDate && scheduled.amount === actual.amount &&
      !!merchantName(scheduled) && merchantName(scheduled) === merchantName(actual))
      .map((actual) => ({ scheduled, actual })));
  for (const pair of exactPairs) {
    if (exactPairs.filter((item) => recurringOccurrenceKey(item.scheduled) === recurringOccurrenceKey(pair.scheduled)).length !== 1 ||
      exactPairs.filter((item) => item.actual.sourceId === pair.actual.sourceId).length !== 1) continue;
    match(pair.scheduled, pair.actual, true);
  }

  const reviews: RecurringReview[] = schedules
    .filter((entry) => !matchedSchedules.has(recurringOccurrenceKey(entry)))
    .map((scheduled) => ({
      scheduled,
      candidates: actuals.filter((actual) => !matchedActuals.has(actual.sourceId) &&
        actual.recurringDecision !== "matched" && !isSeparate(scheduled, actual) &&
        canLinkRecurringOccurrence(scheduled, actual) &&
        (merchantName(scheduled) === merchantName(actual) ||
          Math.abs(scheduled.amount - actual.amount) <= Math.max(1, scheduled.amount * 0.1))),
    }))
    .filter((review) => review.candidates.length > 0);

  const actualMatches = new Map(matches.map((item) => [item.actual.sourceId, item]));
  const separated = actuals.flatMap((actual) => {
    if (actual.recurringDecision !== "separate") return [];
    const scheduled = schedules.find((item) => isSeparate(item, actual));
    return scheduled && canLinkRecurringOccurrence(scheduled, actual) ? [{ scheduled, actual }] : [];
  });
  return {
    matches,
    reviews,
    separated,
    occurrences: occurrences.filter((entry) => !matchedSchedules.has(recurringOccurrenceKey(entry))).map((entry) => {
      const linked = actualMatches.get(entry.sourceId);
      if (!linked) return entry;
      return {
        ...entry,
        cadence: linked.scheduled.cadence,
        recurringSourceId: linked.scheduled.sourceId,
        scheduledDate: linked.scheduled.occurrenceDate,
        creditCardId: entry.creditCardId ?? (entry.cardPaymentDay == null ? linked.scheduled.creditCardId : null),
        recurringMatch: linked.automatic ? "automatic" as const : "manual" as const,
      };
    }),
  };
}
