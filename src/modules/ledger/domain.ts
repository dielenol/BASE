import { RECURRING_MATCH_WINDOW_DAYS, getRecurringOccurrenceDate, recurringOccurrenceKey, reconcileRecurringOccurrences } from "@/modules/ledger/recurring-reconciliation";
import { getLoanPaymentDay, getLoanScheduleEndDate, getLoanMonthlyPayment } from "@/modules/ledger/loan-calculations";
export { getRecurringOccurrenceDate } from "@/modules/ledger/recurring-reconciliation";
export { buildLoanSummary, getLoanMonthlyPayment } from "@/modules/ledger/loan-calculations";

export const CATEGORIES = [
  "공용 생활비",
  "공용 고정지출",
  "개인 식비/카페",
  "개인 생활비",
  "교통비",
  "개인 고정지출",
  "개인 통신비",
  "의료비",
  "대출",
  "보험",
  "공용 문화비",
  "개인 문화비",
  "가족행사/용돈",
  "경조사/개인선물",
  "기타",
] as const;

export type Category = (typeof CATEGORIES)[number];
export type EntryKind = "income" | "expense";
export type EntryCadence = "fixed" | "variable";
export type EntryRepeat = "none" | "monthly" | "daily";
export type EntrySource = "manual" | "hyundai-card" | "kb-bank";
export type EntryPaymentMethod = "cash" | "bank-account" | "credit-card";
export type EntryAggregationStatus = "included" | "excluded" | "review";
export type EntryClassificationSource = "parser" | "rule" | "manual" | "legacy";
export type ClassificationRuleTarget = "all" | "merchant" | "title" | "account" | "memo";
export type ClassificationRuleKind = "all" | EntryKind;
export type ImportTombstoneReason = "deleted" | "ignored" | "cancelled" | "refunded";
export type DuplicateCandidateStatus = "pending" | "kept" | "ignored" | "stale";
export type ReconciliationStatus = "matched" | "pending";
export type LoanKind = "amortized" | "credit-line";
export type LoanRepaymentMethod = "equal-payment" | "equal-principal";

export const LOAN_REPAYMENT_METHOD_LABELS: Record<LoanRepaymentMethod, string> = {
  "equal-payment": "원리금균등상환",
  "equal-principal": "원금균등상환",
};

export type CreditCard = {
  id: string;
  name: string;
  catalogCardId?: string | null;
  importAccounts?: string[];
  monthlyTargetAmount?: number | null;
  statementClosingDay: number;
  paymentDay: number;
};

export const PAYMENT_METHODS = ["cash", "bank-account", "credit-card"] as const;
export const DEFAULT_CARD_PAYMENT_DAY = 14;
export const PAYMENT_METHOD_LABELS: Record<EntryPaymentMethod, string> = {
  cash: "현금",
  "bank-account": "계좌",
  "credit-card": "신용카드",
};
export const AGGREGATION_STATUS_LABELS: Record<EntryAggregationStatus, string> = {
  included: "집계포함",
  excluded: "집계제외",
  review: "검토필요",
};
export const CLASSIFICATION_RULE_TARGETS = ["all", "merchant", "title", "account", "memo"] as const;
export const CLASSIFICATION_RULE_TARGET_LABELS: Record<ClassificationRuleTarget, string> = {
  all: "전체",
  merchant: "가맹점 별칭",
  title: "항목명",
  account: "계좌/수단",
  memo: "메모",
};
export const CLASSIFICATION_RULE_KINDS = ["all", "income", "expense"] as const;
export const CLASSIFICATION_RULE_KIND_LABELS: Record<ClassificationRuleKind, string> = {
  all: "전체",
  income: "수입",
  expense: "지출",
};

export type CardInstallment = {
  totalAmount: number;
  totalMonths: number;
};

export type LoanPrepayment = {
  id: string;
  date: string;
  principalAmount: number;
  interestAmount: number;
  feeAmount: number;
  /** False when the cash withdrawal is already recorded separately in the ledger. */
  recordExpense?: boolean;
  /** Used for future installments when a legacy loan has no repayment method. */
  repaymentMethod?: LoanRepaymentMethod;
  /** Server-owned installment cutoff; absent on legacy history. */
  appliedAfterPaymentCount?: number;
};

export type LoanDetails = {
  loanKind?: LoanKind;
  /** Missing on legacy loans, whose manually entered payments remain unchanged. */
  repaymentMethod?: LoanRepaymentMethod;
  principalAmount: number;
  annualInterestRate: number;
  totalPaymentMonths?: number;
  monthlyPaymentAmount: number;
  paymentDay?: number;
  paidPaymentCount?: number;
  paidPrincipalAmount?: number;
  prepayments?: LoanPrepayment[];
};

export type ClassificationRule = {
  id: string;
  keyword: string;
  target: ClassificationRuleTarget;
  kind: ClassificationRuleKind;
  category: Category;
  aggregationStatus: EntryAggregationStatus;
  paymentMethod?: EntryPaymentMethod;
  priority?: number;
  createdAt: string;
};

export type MerchantAlias = {
  id: string;
  alias: string;
  canonical: string;
  priority: number;
  createdAt: string;
};

export type LedgerEntry = {
  id: string;
  title: string;
  amount: number;
  kind: EntryKind;
  cadence: EntryCadence;
  category: Category;
  date: string;
  repeat: EntryRepeat;
  occurrenceDay?: number | null;
  endDate?: string | null;
  account: string;
  memo?: string | null;
  settled: boolean;
  paymentMethod?: EntryPaymentMethod | null;
  cardPaymentDay?: number | null;
  creditCardId?: string | null;
  aggregationStatus?: EntryAggregationStatus | null;
  source?: EntrySource | null;
  sourceKey?: string | null;
  fingerprint?: string | null;
  duplicateKey?: string | null;
  merchantKey?: string | null;
  canonicalMerchant?: string | null;
  classificationSource?: EntryClassificationSource | null;
  classificationRuleId?: string | null;
  classificationConfidence?: number | null;
  sourceFileName?: string | null;
  syncedAt?: Date | null;
  installment?: CardInstallment | null;
  loan?: LoanDetails | null;
  recurringEntryId?: string | null;
  recurringOccurrenceDate?: string | null;
  recurringDecision?: "matched" | "separate" | null;
  skippedOccurrenceDates?: string[];
};

export type CardSyncRecord = {
  id: string;
  source: Exclude<EntrySource, "manual">;
  syncedAt: Date | string;
  fileName: string;
  statementName: string;
  importedCount: number;
  skippedCount: number;
  suspectedDuplicateCount?: number;
  reconciledCount?: number;
  pendingReconciliationCount?: number;
  ignoredCount?: number;
  latestApprovedDate?: string | null;
  fileHash?: string | null;
  parserVersion?: string | null;
};

export type LedgerImportTombstone = {
  id: string;
  source: Exclude<EntrySource, "manual">;
  sourceKey?: string | null;
  fingerprint?: string | null;
  originalEntryId?: string | null;
  title: string;
  amount: number;
  date: string;
  reason: ImportTombstoneReason;
  reconciliationStatus?: ReconciliationStatus | null;
  note?: string | null;
  createdAt: Date | string;
};

export type LedgerDuplicateCandidate = {
  id: string;
  existingEntryId: string;
  candidateEntryId: string;
  duplicateKey: string;
  similarity: number;
  reason: string;
  status: DuplicateCandidateStatus;
  candidateAggregationStatus: EntryAggregationStatus;
  existingEntry?: Pick<LedgerEntry, "id" | "title" | "amount" | "date" | "source">;
  candidateEntry?: Pick<LedgerEntry, "id" | "title" | "amount" | "date" | "source">;
  createdAt: Date | string;
};

export type ClassificationSuggestion = {
  merchantKey: string;
  merchantName: string;
  category: Category;
  aggregationStatus: EntryAggregationStatus;
  paymentMethod: EntryPaymentMethod;
  sampleCount: number;
};

export type ClassificationHistorySample = Omit<ClassificationSuggestion, "sampleCount"> & {
  entryId?: string;
};

export type ClassificationSuggestionSample = ClassificationHistorySample & {
  /** Number of distinct transactions represented by a database group. */
  sampleCount?: number;
  /** Last source position keeps the same merchant label when raw groups merge. */
  lastPosition?: number;
};

export type LedgerSourceFreshness = {
  source: Exclude<EntrySource, "manual">;
  lastImportedAt?: Date | string | null;
  latestApprovedDate?: string | null;
  elapsedDays: number | null;
  status: "never" | "fresh" | "stale";
};

export type LedgerOccurrence = LedgerEntry & {
  occurrenceDate: string;
  /** Stable identity for a regular loan installment, before banking-day adjustment. */
  contractualDate?: string;
  sourceId: string;
  monthKey: string;
  recurringSourceId?: string;
  scheduledDate?: string;
  recurringMatch?: "automatic" | "manual";
  loanPrepaymentId?: string;
  loanEntryId?: string;
};

export type MonthlyLedgerBudget = {
  budgets: Record<Category, number>;
  excludedCategories: Category[];
};

export type LedgerState = {
  entries: LedgerEntry[];
  creditCards: CreditCard[];
  budgets: Record<Category, number>;
  budgetExcludedCategories: Category[];
  monthlyBudgets?: Record<string, MonthlyLedgerBudget>;
  cashReserve: number;
  /** Ledger occurrences left out of the available-cash projection; never of ledger totals. */
  cashflowExclusions?: string[];
  cardSyncs: CardSyncRecord[];
  classificationRules: ClassificationRule[];
  merchantAliases: MerchantAlias[];
  duplicateCandidates: LedgerDuplicateCandidate[];
  importTombstones: LedgerImportTombstone[];
  classificationSuggestions: ClassificationSuggestion[];
};

export type CategorySummary = {
  category: Category;
  amount: number;
  budget: number;
  isBudgetExcluded: boolean;
  ratio: number;
  remaining: number;
};

export type MonthTrend = {
  monthKey: string;
  income: number;
  expense: number;
  cashFlow: number;
};

export type LedgerAnalytics = {
  selectedMonth: string;
  monthlyOccurrences: LedgerOccurrence[];
  periodOccurrences: LedgerOccurrence[];
  monthlyIncome: number;
  monthlyExpense: number;
  monthlyCashFlow: number;
  fixedIncome: number;
  fixedExpense: number;
  variableIncome: number;
  variableExpense: number;
  freeCashAfterFixed: number;
  projectedReserve: number;
  savingsRate: number;
  dailyBurn: number;
  runwayDays: number | null;
  periodIncome: number;
  periodExpense: number;
  periodCashFlow: number;
  categoryMonthly: CategorySummary[];
  categoryPeriod: CategorySummary[];
  trend: MonthTrend[];
};

export type InstallmentProgress = {
  totalAmount: number;
  totalMonths: number;
  paidMonths: number;
  remainingMonths: number;
  paidAmount: number;
  remainingAmount: number;
  currentAmount: number;
};

export type LoanMonthlyPayment = {
  monthKey: string;
  contractualDate: string;
  dueDate: string;
  installmentNumber: number | null;
  principalAmount: number;
  interestAmount: number;
  totalAmount: number;
  /** Reflected as paid using paymentBasis; schedule-based payments are estimates. */
  isPaid: boolean;
  paymentBasis: "schedule" | "manual" | "transaction";
  actualDate?: string | null;
};

export const DEFAULT_BUDGETS = Object.fromEntries(
  CATEGORIES.map((category) => [category, 0]),
) as Record<Category, number>;

export const EMPTY_LEDGER_STATE: LedgerState = {
  entries: [],
  creditCards: [],
  budgets: { ...DEFAULT_BUDGETS },
  budgetExcludedCategories: [],
  cashReserve: 0,
  cardSyncs: [],
  classificationRules: [],
  merchantAliases: [],
  duplicateCandidates: [],
  importTombstones: [],
  classificationSuggestions: [],
};

const wonFormatter = new Intl.NumberFormat("ko-KR", {
  style: "currency",
  currency: "KRW",
  maximumFractionDigits: 0,
});

export function formatCurrency(amount: number) {
  return wonFormatter.format(Math.round(amount));
}

export function normalizePaymentMethod(value: unknown): EntryPaymentMethod | undefined {
  return typeof value === "string" && PAYMENT_METHODS.includes(value as EntryPaymentMethod)
    ? (value as EntryPaymentMethod)
    : undefined;
}

export function normalizeCardPaymentDay(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 31
    ? value
    : undefined;
}

export function getCreditCardById(
  creditCards: readonly CreditCard[],
  creditCardId: unknown,
) {
  return typeof creditCardId === "string"
    ? creditCards.find((card) => card.id === creditCardId)
    : undefined;
}

export function getEntryCreditCard(
  entry: { creditCardId?: unknown; account?: string; cardPaymentDay?: unknown; paymentMethod?: unknown },
  creditCards: readonly CreditCard[],
) {
  if (entry.creditCardId) return getCreditCardById(creditCards, entry.creditCardId);
  // Legacy entries may carry the exact card name but predate the card relation.
  // An explicit payment-day override or ambiguous name must remain untouched.
  if (!entry.account || entry.cardPaymentDay != null || entry.paymentMethod !== "credit-card") return undefined;
  const matches = creditCards.filter((card) => normalizeMerchantKey(card.name) === normalizeMerchantKey(entry.account!));
  return matches.length === 1 ? matches[0] : undefined;
}

export function getEntryCardPaymentDay(
  entry: { cardPaymentDay?: unknown; creditCardId?: unknown; account?: string; paymentMethod?: unknown },
  creditCards: readonly CreditCard[] = [],
) {
  return getEntryCreditCard(entry, creditCards)?.paymentDay ??
    normalizeCardPaymentDay(entry.cardPaymentDay) ??
    DEFAULT_CARD_PAYMENT_DAY;
}

export function normalizeAggregationStatus(
  value: unknown,
): EntryAggregationStatus | undefined {
  return value === "included" || value === "excluded" || value === "review"
    ? value
    : undefined;
}

export function getEntryPaymentMethod(
  entry: Pick<LedgerEntry, "account" | "source"> & { paymentMethod?: unknown },
): EntryPaymentMethod {
  const explicitMethod = normalizePaymentMethod(entry.paymentMethod);
  if (explicitMethod) return explicitMethod;
  if (entry.source === "hyundai-card") return "credit-card";
  if (entry.source === "kb-bank") return "bank-account";

  const account = entry.account.toLowerCase();
  if (/계좌|통장|자동이체|체크|kb|국민/.test(account)) return "bank-account";
  if (/신용|카드/.test(account)) return "credit-card";
  return "cash";
}

export function getEntryAggregationStatus(
  entry: Pick<LedgerEntry, "source"> & { aggregationStatus?: unknown },
): EntryAggregationStatus {
  return normalizeAggregationStatus(entry.aggregationStatus) ?? "included";
}

export function getAccountingMonthKey(date: Date | string = new Date()) {
  const sourceDate = typeof date === "string" ? dateKeyToDate(date) : date;
  const monthDate = new Date(sourceDate.getFullYear(), sourceDate.getMonth(), 1);
  if (sourceDate.getDate() >= 14) monthDate.setMonth(monthDate.getMonth() + 1);
  return getCurrentMonthKey(monthDate);
}

export function getCurrentMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function toMonthKey(date: string) {
  return date.slice(0, 7);
}

export function monthLabel(monthKey: string) {
  const [year, month] = monthKey.split("-");
  return `${year}.${month}`;
}

export function getMonthStart(monthKey: string) {
  return `${addMonths(monthKey, -1)}-14`;
}

export function getMonthEnd(monthKey: string) {
  return `${monthKey}-13`;
}

export function monthPeriodLabel(monthKey: string) {
  return `${getMonthStart(monthKey)} ~ ${getMonthEnd(monthKey)}`;
}

export function addMonths(monthKey: string, amount: number) {
  const [year, month] = parseMonthKey(monthKey);
  return getCurrentMonthKey(new Date(year, month - 1 + amount, 1));
}

export function getOccurrences(entries: LedgerEntry[], startDate: string, endDate: string, creditCards: readonly CreditCard[] = []) {
  return getLedgerReconciliation(entries, startDate, endDate, creditCards).occurrences;
}

export function getRawOccurrences(entries: LedgerEntry[], startDate: string, endDate: string, creditCards: readonly CreditCard[] = []) {
  return entries.flatMap((entry) => {
    const card = getEntryCreditCard(entry, creditCards);
    const resolved = card ? { ...entry, creditCardId: card.id } : entry;
    const regular = expandEntry(resolved, startDate, endDate)
      .filter((occurrence) => !entry.skippedOccurrenceDates?.includes(getRecurringOccurrenceDate(occurrence)));
    const prepayments: LedgerOccurrence[] = (entry.loan?.prepayments ?? [])
      .filter((payment) => payment.recordExpense !== false && between(payment.date, startDate, endDate))
      .map((payment) => ({ ...toOccurrence(resolved, payment.date),
        id: `loan-prepayment:${entry.id}:${payment.id}`, sourceId: `loan-prepayment:${entry.id}:${payment.id}`,
        loanPrepaymentId: payment.id, loanEntryId: entry.id, title: `${entry.title} 중도상환`,
        date: payment.date, amount: payment.principalAmount + payment.interestAmount + payment.feeAmount,
        repeat: "none", loan: null, installment: null, settled: true,
        recurringEntryId: null, recurringOccurrenceDate: null, recurringDecision: null,
        memo: `원금 ${formatCurrency(payment.principalAmount)} · 정산 이자 ${formatCurrency(payment.interestAmount)} · 수수료 ${formatCurrency(payment.feeAmount)}`,
      }));
    return [...regular, ...prepayments];
  });
}

/** Resolve a saved recurring identity without treating its contractual date as a cash-date range. */
export function getRawOccurrenceByIdentity(entry: LedgerEntry, date: string, creditCards: readonly CreditCard[] = []) {
  if (entry.loan) {
    const [year, month] = parseMonthKey(date.slice(0, 7));
    const day = Math.min(getLoanPaymentDay(entry), new Date(year, month, 0).getDate());
    if (Number(date.slice(8, 10)) !== day) return undefined;
  }
  const effectiveDate = entry.loan ? getLoanMonthlyPayment(entry, date.slice(0, 7), date)?.dueDate : date;
  if (!effectiveDate) return undefined;
  return getRawOccurrences([entry], effectiveDate, effectiveDate, creditCards)
    .find((occurrence) => !occurrence.loanPrepaymentId && getRecurringOccurrenceDate(occurrence) === date);
}

export function getLedgerReconciliation(entries: LedgerEntry[], startDate: string, endDate: string, creditCards: readonly CreditCard[] = []) {
  const raw = getRawOccurrences(entries,
    addDays(startDate, -RECURRING_MATCH_WINDOW_DAYS), addDays(endDate, RECURRING_MATCH_WINDOW_DAYS), creditCards);
  const keys = new Set(raw.map(recurringOccurrenceKey));
  const addOccurrence = (occurrence: LedgerOccurrence | undefined) => {
    if (!occurrence || keys.has(recurringOccurrenceKey(occurrence))) return;
    keys.add(recurringOccurrenceKey(occurrence));
    raw.push(occurrence);
  };
  // A saved legacy link can be outside the effective-date query window after a
  // long holiday. Hydrate its exact pair so it is neither dropped nor counted twice.
  for (const actualEntry of entries.filter((entry) => entry.repeat === "none")) {
    const parent = actualEntry.recurringEntryId ? entries.find((entry) => entry.id === actualEntry.recurringEntryId) : undefined;
    if (!parent || !actualEntry.recurringOccurrenceDate ||
      (!keys.has(`${parent.id}:${actualEntry.recurringOccurrenceDate}`) && !keys.has(`${actualEntry.id}:${actualEntry.date}`))) continue;
    const scheduled = getRawOccurrenceByIdentity(parent, actualEntry.recurringOccurrenceDate, creditCards);
    if (scheduled) {
      addOccurrence(scheduled);
      addOccurrence(getRawOccurrences([actualEntry], actualEntry.date, actualEntry.date, creditCards)[0]);
    }
  }
  // Legacy exact-date withdrawals can also precede a long banking closure.
  // Only hydrate contractual pairs touching the query, rather than expanding
  // every candidate's date window and offering unrelated transactions.
  const actualEntries = entries.filter((entry) => entry.repeat === "none");
  const rawActualDates = new Set(raw.filter((entry) => entry.repeat === "none").map((entry) => entry.occurrenceDate));
  for (const entry of entries.filter((entry) => entry.loan && entry.repeat === "monthly")) {
    for (const date of rawActualDates) addOccurrence(getRawOccurrenceByIdentity(entry, date, creditCards));
  }
  const contractualDates = new Set(raw.filter((entry) => entry.loan && entry.contractualDate).map(getRecurringOccurrenceDate));
  for (const entry of actualEntries.filter((entry) => contractualDates.has(entry.date))) {
    addOccurrence(getRawOccurrences([entry], entry.date, entry.date, creditCards)[0]);
  }
  const result = reconcileRecurringOccurrences(raw);
  return {
    ...result,
    matches: result.matches.filter(({ scheduled, actual }) => between(scheduled.occurrenceDate, startDate, endDate) ||
      between(actual.occurrenceDate, startDate, endDate)),
    separated: result.separated.filter(({ scheduled, actual }) => between(scheduled.occurrenceDate, startDate, endDate) ||
      between(actual.occurrenceDate, startDate, endDate)),
    reviews: result.reviews.filter(({ scheduled }) => between(scheduled.occurrenceDate, startDate, endDate)),
    occurrences: result.occurrences.filter((entry) => between(entry.occurrenceDate, startDate, endDate))
      .sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate)),
  };
}

export function createEntryId() {
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createClassificationRuleId() {
  return `rule-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createMerchantAliasId() {
  return `alias-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function applyClassificationRulesToEntries(
  entries: LedgerEntry[],
  rules: readonly ClassificationRule[],
) {
  if (rules.length === 0) return entries;
  const orderedRules = orderClassificationRules(rules);
  return entries.map((entry) => applyOrderedClassificationRulesToEntry(entry, orderedRules));
}

export function applyClassificationRulesToEntry(
  entry: LedgerEntry,
  rules: readonly ClassificationRule[],
): LedgerEntry {
  return applyOrderedClassificationRulesToEntry(entry, orderClassificationRules(rules));
}

export function applyOrderedClassificationRulesToEntry(
  entry: LedgerEntry,
  orderedRules: readonly ClassificationRule[],
): LedgerEntry {
  const matchingRule = orderedRules.find((rule) => entryMatchesClassificationRule(entry, rule));
  if (!matchingRule) return entry;

  return {
    ...entry,
    category: matchingRule.category,
    aggregationStatus: matchingRule.aggregationStatus,
    ...(matchingRule.paymentMethod ? { paymentMethod: matchingRule.paymentMethod } : {}),
    classificationSource: "rule",
    classificationRuleId: matchingRule.id,
    classificationConfidence: 100,
  };
}

export function getMatchingClassificationRule(
  entry: LedgerEntry,
  rules: readonly ClassificationRule[],
) {
  return orderClassificationRules(rules)
    .find((rule) => entryMatchesClassificationRule(entry, rule));
}

export function entryMatchesClassificationRule(
  entry: LedgerEntry,
  rule: ClassificationRule,
) {
  const keyword = normalizeClassificationText(rule.keyword);
  if (!keyword || (rule.kind !== "all" && entry.kind !== rule.kind)) return false;
  return getClassificationTargetText(entry, rule.target).includes(keyword);
}

export function normalizeClassificationRules(value: unknown): ClassificationRule[] {
  if (!Array.isArray(value)) return [];
  const normalized = value.flatMap((rule, index) => {
    const normalized = normalizeClassificationRule(rule, (value.length - index) * 10);
    return normalized ? [normalized] : [];
  });
  return orderClassificationRules(normalized);
}

export function normalizeMerchantAliases(value: unknown): MerchantAlias[] {
  if (!Array.isArray(value)) return [];
  const normalized = value.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const alias = item as Partial<MerchantAlias>;
    const aliasText = typeof alias.alias === "string" ? alias.alias.trim() : "";
    const canonical = typeof alias.canonical === "string" ? alias.canonical.trim() : "";
    if (!aliasText || !canonical) return [];
    return [{
      id: typeof alias.id === "string" && alias.id.trim() ? alias.id : createMerchantAliasId(),
      alias: aliasText,
      canonical,
      priority: normalizePriority(alias.priority, (value.length - index) * 10),
      createdAt: typeof alias.createdAt === "string" && alias.createdAt.trim()
        ? alias.createdAt
        : new Date().toISOString(),
    }];
  });
  return orderMerchantAliases(normalized);
}

export function applyMerchantAliasesToEntry(
  entry: LedgerEntry,
  aliases: readonly MerchantAlias[],
): LedgerEntry {
  return applyOrderedMerchantAliasesToEntry(entry, orderMerchantAliases(aliases));
}

export function applyOrderedMerchantAliasesToEntry(
  entry: LedgerEntry,
  orderedAliases: readonly MerchantAlias[],
): LedgerEntry {
  const normalizedTitle = normalizeMerchantKey(entry.title);
  const match = orderedAliases
    .find((alias) => normalizedTitle.includes(normalizeMerchantKey(alias.alias)));
  const canonicalMerchant = match?.canonical ?? entry.canonicalMerchant ?? entry.title;
  return {
    ...entry,
    canonicalMerchant,
    merchantKey: normalizeMerchantKey(canonicalMerchant),
  };
}

export function normalizeMerchantKey(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

export function buildClassificationSuggestions(
  entries: readonly Pick<LedgerEntry, "id" | "title" | "account" | "category" | "classificationSource" | "merchantKey" | "canonicalMerchant" | "aggregationStatus" | "paymentMethod" | "source">[],
  historySamples: readonly ClassificationHistorySample[] = [],
): ClassificationSuggestion[] {
  const samples: ClassificationHistorySample[] = historySamples.length > 0
    ? [...historySamples]
    : entries.flatMap((entry) => {
        if (entry.category === "기타" || entry.classificationSource === "parser") return [];
        return [{
          entryId: entry.id,
          merchantKey: entry.merchantKey || normalizeMerchantKey(entry.canonicalMerchant || entry.title),
          merchantName: entry.canonicalMerchant || entry.title,
          category: entry.category,
          aggregationStatus: getEntryAggregationStatus(entry),
          paymentMethod: getEntryPaymentMethod(entry),
        }];
      });
  return buildClassificationSuggestionsFromSamples(samples);
}

/** Weighted raw merchant groups use the same normalization and history semantics. */
export function buildClassificationSuggestionsFromSamples(
  samples: readonly ClassificationSuggestionSample[],
): ClassificationSuggestion[] {
  const groups = new Map<string, { merchantName: string; category: Category; aggregationStatus: EntryAggregationStatus; paymentMethod: EntryPaymentMethod; count: number; lastPosition: number }>();
  const seenEntryClassifications = new Set<string>();
  for (const [sampleIndex, sample] of samples.entries()) {
    if (sample.category === "기타") continue;
    const merchantKey = sample.merchantKey;
    if (!merchantKey) continue;
    const key = [merchantKey, sample.category, sample.aggregationStatus, sample.paymentMethod].join(":");
    const distinctKey = `${sample.entryId ?? `sample-${sampleIndex}`}:${key}`;
    if (seenEntryClassifications.has(distinctKey)) continue;
    seenEntryClassifications.add(distinctKey);
    const current = groups.get(key);
    const lastPosition = sample.lastPosition ?? sampleIndex;
    groups.set(key, {
      merchantName: !current || lastPosition >= current.lastPosition ? sample.merchantName : current.merchantName,
      category: sample.category,
      aggregationStatus: sample.aggregationStatus,
      paymentMethod: sample.paymentMethod,
      count: (current?.count ?? 0) + (sample.sampleCount ?? 1),
      lastPosition: Math.max(current?.lastPosition ?? lastPosition, lastPosition),
    });
  }
  return [...groups.entries()]
    .filter(([, value]) => value.count >= 2)
    .map(([key, value]) => ({
      merchantKey: key.split(":", 1)[0],
      merchantName: value.merchantName,
      category: value.category,
      aggregationStatus: value.aggregationStatus,
      paymentMethod: value.paymentMethod,
      sampleCount: value.count,
    }))
    .sort((left, right) => right.sampleCount - left.sampleCount || left.merchantName.localeCompare(right.merchantName, "ko-KR"))
    .slice(0, 20);
}

export function buildLedgerSourceFreshness(
  syncs: readonly CardSyncRecord[],
  today: string,
  staleAfterDays = 7,
): LedgerSourceFreshness[] {
  return (["hyundai-card", "kb-bank"] as const).map((source) => {
    const sourceSyncs = syncs.filter((sync) => sync.source === source);
    const latestImport = [...sourceSyncs]
      .sort((left, right) => new Date(right.syncedAt).getTime() - new Date(left.syncedAt).getTime())[0];
    const latestApprovedDate = sourceSyncs
      .flatMap((sync) => sync.latestApprovedDate ? [sync.latestApprovedDate] : [])
      .sort((left, right) => right.localeCompare(left))[0] ?? null;
    const elapsedDays = latestApprovedDate
      ? getDateDistance(latestApprovedDate, today)
      : null;
    return {
      source,
      lastImportedAt: latestImport?.syncedAt ?? null,
      latestApprovedDate,
      elapsedDays,
      status: !latestImport ? "never" : elapsedDays !== null && elapsedDays > staleAfterDays ? "stale" : "fresh",
    };
  });
}

export function getLedgerBudget(state: LedgerState, month: string): MonthlyLedgerBudget {
  return state.monthlyBudgets?.[month] ?? { budgets: state.budgets, excludedCategories: state.budgetExcludedCategories };
}

export function buildLedgerAnalytics(
  state: LedgerState,
  selectedMonth: string,
  periodStart = getMonthStart(selectedMonth),
  periodEnd = getMonthEnd(selectedMonth),
): LedgerAnalytics {
  const monthBudget = getLedgerBudget(state, selectedMonth);
  const monthlyStart = getMonthStart(selectedMonth);
  const monthlyEnd = getMonthEnd(selectedMonth);
  const normalizedPeriodStart = periodStart <= periodEnd ? periodStart : periodEnd;
  const normalizedPeriodEnd = periodStart <= periodEnd ? periodEnd : periodStart;
  const monthlyOccurrences = getOccurrences(state.entries, monthlyStart, monthlyEnd, state.creditCards);
  const periodOccurrences = getOccurrences(state.entries, normalizedPeriodStart, normalizedPeriodEnd, state.creditCards);
  const monthlyIncome = sumByKind(monthlyOccurrences, "income");
  const monthlyExpense = sumByKind(monthlyOccurrences, "expense");
  const fixedIncome = sumMatching(monthlyOccurrences, "income", "fixed");
  const fixedExpense = sumMatching(monthlyOccurrences, "expense", "fixed");
  const variableIncome = sumMatching(monthlyOccurrences, "income", "variable");
  const variableExpense = sumMatching(monthlyOccurrences, "expense", "variable");
  const monthlyCashFlow = monthlyIncome - monthlyExpense;
  const dailyBurn = monthlyExpense / getInclusiveDayCount(monthlyStart, monthlyEnd);
  const trend = Array.from({ length: 6 }, (_, index) => {
    const monthKey = addMonths(selectedMonth, index - 5);
    const occurrences = getOccurrences(
      state.entries,
      getMonthStart(monthKey),
      getMonthEnd(monthKey),
      state.creditCards,
    );
    const income = sumByKind(occurrences, "income");
    const expense = sumByKind(occurrences, "expense");
    return { monthKey, income, expense, cashFlow: income - expense };
  });

  return {
    selectedMonth,
    monthlyOccurrences,
    periodOccurrences,
    monthlyIncome,
    monthlyExpense,
    monthlyCashFlow,
    fixedIncome,
    fixedExpense,
    variableIncome,
    variableExpense,
    freeCashAfterFixed: monthlyIncome - fixedExpense,
    projectedReserve: state.cashReserve + monthlyCashFlow,
    savingsRate: monthlyIncome > 0 ? monthlyCashFlow / monthlyIncome : 0,
    dailyBurn,
    runwayDays: dailyBurn > 0 ? state.cashReserve / dailyBurn : null,
    periodIncome: sumByKind(periodOccurrences, "income"),
    periodExpense: sumByKind(periodOccurrences, "expense"),
    periodCashFlow:
      sumByKind(periodOccurrences, "income") - sumByKind(periodOccurrences, "expense"),
    categoryMonthly: summarizeCategories(
      monthlyOccurrences,
      monthBudget.budgets,
      monthBudget.excludedCategories,
    ),
    categoryPeriod: summarizeCategories(
      periodOccurrences,
      monthBudget.budgets,
      monthBudget.excludedCategories,
    ),
    trend,
  };
}

export function getInstallmentProgress(
  entry: LedgerEntry,
  selectedMonth: string,
): InstallmentProgress | null {
  if (!entry.installment) return null;
  const totalAmount = Math.max(0, Math.round(entry.installment.totalAmount));
  const totalMonths = Math.max(1, Math.round(entry.installment.totalMonths));
  if (totalAmount <= 0 || totalMonths <= 1) return null;

  const firstMonth = getAccountingMonthKey(entry.date);
  const paidMonths = clamp(getMonthDistance(firstMonth, selectedMonth) + 1, 0, totalMonths);
  const paidAmount = getInstallmentPaidAmount(totalAmount, totalMonths, paidMonths);
  const currentAmount =
    paidMonths > 0 ? getInstallmentMonthAmount(totalAmount, totalMonths, paidMonths) : 0;

  return {
    totalAmount,
    totalMonths,
    paidMonths,
    remainingMonths: totalMonths - paidMonths,
    paidAmount,
    remainingAmount: totalAmount - paidAmount,
    currentAmount,
  };
}

export function getEntryRecurrenceEndDate(entry: LedgerEntry) {
  const scheduleEnd = getLoanScheduleEndDate(entry);
  if (!scheduleEnd) return entry.endDate ?? null;
  if (!entry.endDate) return scheduleEnd;
  return entry.endDate < scheduleEnd ? entry.endDate : scheduleEnd;
}

/**
 * Card imports store the whole approved amount on the approval date and keep the schedule
 * in `installment`. Expanding it here is what makes monthly totals and the cash flow
 * forecast bill one instalment per month instead of the full purchase up front.
 */
function getInstallmentSchedule(entry: LedgerEntry) {
  // A loan carries its own schedule, so it wins if both are somehow set.
  if (!entry.installment || entry.loan || entry.repeat !== "none") return null;
  const totalAmount = Math.max(0, Math.round(entry.installment.totalAmount));
  const totalMonths = Math.max(1, Math.round(entry.installment.totalMonths));
  if (totalAmount <= 0 || totalMonths <= 1) return null;
  return { totalAmount, totalMonths };
}

function shiftDateByMonths(date: string, months: number) {
  const monthKey = addMonths(date.slice(0, 7), months);
  const [year, month] = parseMonthKey(monthKey);
  const lastDay = new Date(year, month, 0).getDate();
  const day = Math.min(Number(date.slice(8, 10)), lastDay);
  return `${monthKey}-${String(day).padStart(2, "0")}`;
}

function expandEntry(entry: LedgerEntry, startDate: string, endDate: string): LedgerOccurrence[] {
  const installment = getInstallmentSchedule(entry);
  if (installment) {
    const occurrences: LedgerOccurrence[] = [];
    for (let index = 0; index < installment.totalMonths; index += 1) {
      const date = shiftDateByMonths(entry.date, index);
      if (entry.endDate && date > entry.endDate) break;
      if (!between(date, startDate, endDate)) continue;
      occurrences.push({
        ...toOccurrence(entry, date),
        amount: getInstallmentMonthAmount(
          installment.totalAmount,
          installment.totalMonths,
          index + 1,
        ),
      });
    }
    return occurrences;
  }
  if (entry.repeat === "none") {
    return between(entry.date, startDate, endDate) ? [toOccurrence(entry, entry.date)] : [];
  }
  const entryEndDate = getEntryRecurrenceEndDate(entry);
  if (entry.repeat === "daily") {
    const occurrences: LedgerOccurrence[] = [];
    const first = entry.date > startDate ? entry.date : startDate;
    const last = (entryEndDate ?? endDate) < endDate ? (entryEndDate ?? endDate) : endDate;
    for (let date = first; date <= last; date = addDays(date, 1)) {
      if (date >= entry.date && date <= (entryEndDate ?? endDate)) occurrences.push(toOccurrence(entry, date));
    }
    return occurrences;
  }

  // A month-end contractual loan installment can settle in the following month.
  const firstMonth = max(entry.date.slice(0, 7), entry.loan ? addMonths(startDate.slice(0, 7), -1) : startDate.slice(0, 7));
  const lastMonth = min((entryEndDate ?? endDate).slice(0, 7), endDate.slice(0, 7));
  const occurrences: LedgerOccurrence[] = [];
  for (let month = firstMonth; month <= lastMonth; month = addMonths(month, 1)) {
    if (entry.loan) {
      const payment = getLoanMonthlyPayment(entry, month, endDate);
      if (payment && between(payment.dueDate, startDate, endDate)) {
        occurrences.push({ ...toOccurrence(entry, payment.dueDate), contractualDate: payment.contractualDate,
          amount: payment.totalAmount });
      }
      continue;
    }
    const day = entry.occurrenceDay ?? Number(entry.date.slice(8, 10));
    const [year, monthNumber] = parseMonthKey(month);
    const adjusted = Math.max(1, Math.min(day, new Date(year, monthNumber, 0).getDate()));
    const date = `${month}-${String(adjusted).padStart(2, "0")}`;
    if (date >= entry.date && date <= (entryEndDate ?? endDate) && between(date, startDate, endDate)) {
      occurrences.push(toOccurrence(entry, date));
    }
  }
  return occurrences;
}

function toOccurrence(entry: LedgerEntry, occurrenceDate: string): LedgerOccurrence {
  return { ...entry, occurrenceDate, sourceId: entry.id, monthKey: occurrenceDate.slice(0, 7) };
}

function sumByKind(entries: LedgerOccurrence[], kind: EntryKind) {
  return entries
    .filter((entry) => entry.kind === kind && (entry.aggregationStatus ?? "included") === "included")
    .reduce((sum, entry) => sum + entry.amount, 0);
}

function sumMatching(entries: LedgerOccurrence[], kind: EntryKind, cadence: EntryCadence) {
  return entries
    .filter(
      (entry) =>
        entry.kind === kind &&
        entry.cadence === cadence &&
        (entry.aggregationStatus ?? "included") === "included",
    )
    .reduce((sum, entry) => sum + entry.amount, 0);
}

function summarizeCategories(
  entries: LedgerOccurrence[],
  budgets: Record<Category, number>,
  excluded: readonly Category[],
) {
  const excludedSet = new Set(excluded);
  return CATEGORIES.map((category) => {
    const amount = entries
      .filter(
        (entry) =>
          entry.kind === "expense" &&
          entry.category === category &&
          (entry.aggregationStatus ?? "included") === "included",
      )
      .reduce((sum, entry) => sum + entry.amount, 0);
    const budget = budgets[category] ?? 0;
    const isBudgetExcluded = excludedSet.has(category);
    return {
      category,
      amount,
      budget,
      isBudgetExcluded,
      ratio: !isBudgetExcluded && budget > 0 ? amount / budget : 0,
      remaining: isBudgetExcluded ? 0 : budget - amount,
    };
  }).sort((left, right) => right.amount - left.amount);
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

function max(left: string, right: string) {
  return left > right ? left : right;
}

function min(left: string, right: string) {
  return left < right ? left : right;
}

function getInclusiveDayCount(startDate: string, endDate: string) {
  const start = dateKeyToDate(startDate);
  const end = dateKeyToDate(endDate);
  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / millisecondsPerDay) + 1);
}

function getMonthDistance(startMonth: string, endMonth: string) {
  const [startYear, start] = parseMonthKey(startMonth);
  const [endYear, end] = parseMonthKey(endMonth);
  return (endYear - startYear) * 12 + (end - start);
}

function getInstallmentPaidAmount(
  totalAmount: number,
  totalMonths: number,
  paidMonths: number,
) {
  const baseAmount = Math.floor(totalAmount / totalMonths);
  const remainder = totalAmount % totalMonths;
  return baseAmount * paidMonths + Math.min(remainder, paidMonths);
}

function getInstallmentMonthAmount(
  totalAmount: number,
  totalMonths: number,
  installmentMonth: number,
) {
  const baseAmount = Math.floor(totalAmount / totalMonths);
  const remainder = totalAmount % totalMonths;
  return baseAmount + (installmentMonth <= remainder ? 1 : 0);
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function getClassificationTargetText(
  entry: LedgerEntry,
  target: ClassificationRuleTarget,
) {
  return normalizeClassificationText(
    {
      all: `${entry.canonicalMerchant ?? ""} ${entry.title} ${entry.account} ${entry.memo ?? ""}`,
      merchant: entry.canonicalMerchant ?? entry.title,
      title: entry.title,
      account: entry.account,
      memo: entry.memo ?? "",
    }[target],
  );
}

function normalizeClassificationText(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, "");
}

function normalizeClassificationRule(
  value: unknown,
  fallbackPriority: number,
): ClassificationRule | null {
  if (!value || typeof value !== "object") return null;
  const rule = value as Partial<ClassificationRule>;
  const keyword = typeof rule.keyword === "string" ? rule.keyword.trim() : "";
  if (!keyword) return null;

  const target = CLASSIFICATION_RULE_TARGETS.includes(
    rule.target as ClassificationRuleTarget,
  )
    ? (rule.target as ClassificationRuleTarget)
    : "all";
  const kind = CLASSIFICATION_RULE_KINDS.includes(rule.kind as ClassificationRuleKind)
    ? (rule.kind as ClassificationRuleKind)
    : "all";
  const category = CATEGORIES.includes(rule.category as Category)
    ? (rule.category as Category)
    : "기타";
  const aggregationStatus = normalizeAggregationStatus(rule.aggregationStatus) ?? "included";
  const paymentMethod = normalizePaymentMethod(rule.paymentMethod);
  const createdAt =
    typeof rule.createdAt === "string" && rule.createdAt.trim()
      ? rule.createdAt
      : new Date().toISOString();

  return {
    id:
      typeof rule.id === "string" && rule.id.trim()
        ? rule.id
        : createClassificationRuleId(),
    keyword,
    target,
    kind,
    category,
    aggregationStatus,
    ...(paymentMethod ? { paymentMethod } : {}),
    priority: normalizePriority(rule.priority, fallbackPriority),
    createdAt,
  };
}

function normalizePriority(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(-10_000, Math.min(10_000, Math.round(value)))
    : fallback;
}

function orderClassificationRules(rules: readonly ClassificationRule[]) {
  return [...rules].sort(
    (left, right) =>
      (right.priority ?? 0) - (left.priority ?? 0) ||
      left.createdAt.localeCompare(right.createdAt),
  );
}

function orderMerchantAliases(aliases: readonly MerchantAlias[]) {
  return [...aliases].sort(
    (left, right) =>
      right.priority - left.priority || left.createdAt.localeCompare(right.createdAt),
  );
}

function getDateDistance(startDate: string, endDate: string) {
  const start = Date.UTC(
    Number(startDate.slice(0, 4)),
    Number(startDate.slice(5, 7)) - 1,
    Number(startDate.slice(8, 10)),
  );
  const end = Date.UTC(
    Number(endDate.slice(0, 4)),
    Number(endDate.slice(5, 7)) - 1,
    Number(endDate.slice(8, 10)),
  );
  return Math.max(0, Math.floor((end - start) / (24 * 60 * 60 * 1000)));
}
