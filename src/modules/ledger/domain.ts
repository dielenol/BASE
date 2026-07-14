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
  aggregationStatus?: EntryAggregationStatus | null;
  source?: EntrySource | null;
  sourceKey?: string | null;
  sourceFileName?: string | null;
  syncedAt?: Date | null;
  installment?: { totalAmount: number; totalMonths: number } | null;
  loan?: {
    loanKind?: "amortized" | "credit-line";
    principalAmount: number;
    annualInterestRate: number;
    totalPaymentMonths?: number;
    monthlyPaymentAmount: number;
    paymentDay?: number;
    paidPaymentCount?: number;
    paidPrincipalAmount?: number;
  } | null;
};

export type LedgerOccurrence = LedgerEntry & {
  occurrenceDate: string;
  sourceId: string;
  monthKey: string;
};

export type LedgerState = {
  entries: LedgerEntry[];
  budgets: Record<Category, number>;
  budgetExcludedCategories: Category[];
  cashReserve: number;
  cardSyncs: Array<Record<string, unknown>>;
  classificationRules: Array<Record<string, unknown>>;
};

export const DEFAULT_BUDGETS = Object.fromEntries(
  CATEGORIES.map((category) => [category, 0]),
) as Record<Category, number>;

export const EMPTY_LEDGER_STATE: LedgerState = {
  entries: [],
  budgets: { ...DEFAULT_BUDGETS },
  budgetExcludedCategories: [],
  cashReserve: 0,
  cardSyncs: [],
  classificationRules: [],
};

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat("ko-KR", { style: "currency", currency: "KRW" }).format(amount);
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

export function getMonthStart(monthKey: string) {
  return `${addMonths(monthKey, -1)}-14`;
}

export function getMonthEnd(monthKey: string) {
  return `${monthKey}-13`;
}

export function addMonths(monthKey: string, amount: number) {
  const [year, month] = parseMonthKey(monthKey);
  return getCurrentMonthKey(new Date(year, month - 1 + amount, 1));
}

export function getOccurrences(entries: LedgerEntry[], startDate: string, endDate: string) {
  return entries
    .flatMap((entry) => expandEntry(entry, startDate, endDate))
    .sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate));
}

export function buildLedgerAnalytics(
  state: LedgerState,
  selectedMonth: string,
  periodStart = getMonthStart(selectedMonth),
  periodEnd = getMonthEnd(selectedMonth),
) {
  const monthlyStart = getMonthStart(selectedMonth);
  const monthlyEnd = getMonthEnd(selectedMonth);
  const normalizedPeriodStart = periodStart <= periodEnd ? periodStart : periodEnd;
  const normalizedPeriodEnd = periodStart <= periodEnd ? periodEnd : periodStart;
  const monthlyOccurrences = getOccurrences(state.entries, monthlyStart, monthlyEnd);
  const periodOccurrences = getOccurrences(state.entries, normalizedPeriodStart, normalizedPeriodEnd);
  const monthlyIncome = sumByKind(monthlyOccurrences, "income");
  const monthlyExpense = sumByKind(monthlyOccurrences, "expense");
  const fixedIncome = sumMatching(monthlyOccurrences, "income", "fixed");
  const fixedExpense = sumMatching(monthlyOccurrences, "expense", "fixed");
  const monthlyCashFlow = monthlyIncome - monthlyExpense;
  return {
    selectedMonth,
    monthlyOccurrences,
    periodOccurrences,
    monthlyIncome,
    monthlyExpense,
    monthlyCashFlow,
    fixedIncome,
    fixedExpense,
    variableIncome: sumMatching(monthlyOccurrences, "income", "variable"),
    variableExpense: sumMatching(monthlyOccurrences, "expense", "variable"),
    freeCashAfterFixed: monthlyIncome - fixedExpense,
    projectedReserve: state.cashReserve + monthlyCashFlow,
    savingsRate: monthlyIncome > 0 ? monthlyCashFlow / monthlyIncome : 0,
    periodIncome: sumByKind(periodOccurrences, "income"),
    periodExpense: sumByKind(periodOccurrences, "expense"),
    categoryMonthly: summarizeCategories(
      monthlyOccurrences,
      state.budgets,
      state.budgetExcludedCategories,
    ),
  };
}

export function buildLoanSummary(entry: LedgerEntry, today: string) {
  if (!entry.loan) return null;
  const principal = Math.max(0, entry.loan.principalAmount);
  const paidPrincipal = Math.min(principal, entry.loan.paidPrincipalAmount ?? 0);
  if (entry.loan.loanKind === "credit-line" || !entry.loan.totalPaymentMonths) {
    return {
      paidMonths: null,
      paidPrincipal,
      remainingPrincipal: Math.max(0, principal - paidPrincipal),
      interestIncludedRemainingBalance: null,
      remainingInterestAmount: null,
      repaymentRate: principal > 0 ? paidPrincipal / principal : null,
    };
  }
  const paymentDay = Math.min(31, Math.max(1, entry.loan.paymentDay ?? Number(entry.date.slice(8, 10))));
  const paidMonths = getPaidLoanMonths(entry.date, today, entry.loan.totalPaymentMonths, paymentDay);
  const amortizedPaidPrincipal = Math.min(
    principal,
    Math.floor((principal / entry.loan.totalPaymentMonths) * paidMonths),
  );
  const remainingPrincipal = Math.max(0, principal - amortizedPaidPrincipal);
  const interestIncludedRemainingBalance = Math.max(
    0,
    entry.loan.monthlyPaymentAmount * (entry.loan.totalPaymentMonths - paidMonths),
  );
  return {
    paidMonths,
    paidPrincipal: amortizedPaidPrincipal,
    remainingPrincipal,
    interestIncludedRemainingBalance,
    remainingInterestAmount: Math.max(0, interestIncludedRemainingBalance - remainingPrincipal),
    repaymentRate: principal > 0 ? amortizedPaidPrincipal / principal : 0,
  };
}

function getPaidLoanMonths(startDate: string, today: string, totalMonths: number, paymentDay: number) {
  if (today < startDate) return 0;
  const [startYear, startMonth] = startDate.split("-").map(Number);
  const [todayYear, todayMonth] = today.split("-").map(Number);
  const lastDay = new Date(todayYear, todayMonth, 0).getDate();
  const thisPayment = `${todayYear}-${String(todayMonth).padStart(2, "0")}-${String(Math.min(paymentDay, lastDay)).padStart(2, "0")}`;
  const latestPaidDate = thisPayment <= today ? thisPayment : addMonthsToDate(thisPayment, -1);
  const [paidYear, paidMonth] = latestPaidDate.split("-").map(Number);
  const monthDelta = (paidYear - startYear) * 12 + (paidMonth - startMonth);
  return Math.min(totalMonths, Math.max(0, latestPaidDate >= startDate ? monthDelta + 1 : 0));
}

function addMonthsToDate(date: string, amount: number) {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(year, month - 1 + amount, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

function expandEntry(entry: LedgerEntry, startDate: string, endDate: string): LedgerOccurrence[] {
  if (entry.repeat === "none") {
    return between(entry.date, startDate, endDate) ? [toOccurrence(entry, entry.date)] : [];
  }
  if (entry.repeat === "daily") {
    const occurrences: LedgerOccurrence[] = [];
    const first = entry.date > startDate ? entry.date : startDate;
    const last = (entry.endDate ?? endDate) < endDate ? (entry.endDate ?? endDate) : endDate;
    for (let date = first; date <= last; date = addDays(date, 1)) {
      if (date >= entry.date && date <= (entry.endDate ?? endDate)) occurrences.push(toOccurrence(entry, date));
    }
    return occurrences;
  }

  const firstMonth = max(entry.date.slice(0, 7), startDate.slice(0, 7));
  const lastMonth = min((entry.endDate ?? endDate).slice(0, 7), endDate.slice(0, 7));
  const occurrences: LedgerOccurrence[] = [];
  for (let month = firstMonth; month <= lastMonth; month = addMonths(month, 1)) {
    const day = entry.occurrenceDay ?? Number(entry.date.slice(8, 10));
    const [year, monthNumber] = parseMonthKey(month);
    const adjusted = Math.min(day, new Date(year, monthNumber, 0).getDate());
    const date = `${month}-${String(adjusted).padStart(2, "0")}`;
    if (date >= entry.date && date <= (entry.endDate ?? endDate) && between(date, startDate, endDate)) {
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
