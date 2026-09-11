import type { LedgerEntry, LoanMonthlyPayment } from "./domain";

export type ConfirmedLoanPayment = {
  date: string;
  amount: number;
};

export function getLoanPaymentDay(entry: LedgerEntry) {
  return clamp(
    Math.floor(entry.occurrenceDay ?? entry.loan?.paymentDay ?? Number(entry.date.slice(8, 10))),
    1,
    31,
  );
}

export function getLoanScheduleStartDate(entry: LedgerEntry) {
  const firstMonth = entry.date.slice(0, 7);
  const paymentDay = getLoanPaymentDay(entry);
  const firstCandidate = getLoanPaymentDate(firstMonth, paymentDay);
  return firstCandidate >= entry.date
    ? firstCandidate
    : getLoanPaymentDate(addMonths(firstMonth, 1), paymentDay);
}

/** Keep the configured day when crossing a short month, e.g. Feb 28 -> Mar 31. */
export function getLoanScheduleEndDate(entry: LedgerEntry) {
  const totalMonths = getAmortizedPaymentMonths(entry);
  if (totalMonths === null) return null;
  const firstMonth = getLoanScheduleStartDate(entry).slice(0, 7);
  return getLoanPaymentDate(addMonths(firstMonth, totalMonths - 1), getLoanPaymentDay(entry));
}

export function buildLoanSummary(entry: LedgerEntry, today: string) {
  if (!entry.loan) return null;
  const principal = Math.max(0, entry.loan.principalAmount);
  const totalMonths = getAmortizedPaymentMonths(entry);
  if (totalMonths === null) {
    const paidPrincipal = clamp(entry.loan.paidPrincipalAmount ?? 0, 0, principal);
    return {
      paidMonths: null,
      paidPrincipal,
      remainingPrincipal: Math.max(0, principal - paidPrincipal),
      interestIncludedRemainingBalance: null,
      remainingInterestAmount: null,
      repaymentRate: principal > 0 ? paidPrincipal / principal : null,
      isEstimated: false,
    };
  }

  const explicitPaidMonths = getExplicitPaidMonths(entry, totalMonths);
  const progressDate = entry.endDate && entry.endDate < today ? entry.endDate : today;
  const paidMonths = explicitPaidMonths ?? getLoanPaidMonths(
    getLoanScheduleStartDate(entry),
    progressDate,
    totalMonths,
    getLoanPaymentDay(entry),
  );
  const monthlyAmount = Math.max(0, entry.amount);
  const paidPrincipal = Math.min(
    getLoanPaidPrincipal(principal, totalMonths, paidMonths),
    monthlyAmount * paidMonths,
  );
  const remainingPrincipal = Math.max(0, principal - paidPrincipal);
  const interestIncludedRemainingBalance = monthlyAmount * (totalMonths - paidMonths);

  return {
    paidMonths,
    paidPrincipal,
    remainingPrincipal,
    interestIncludedRemainingBalance,
    remainingInterestAmount: Math.max(0, interestIncludedRemainingBalance - remainingPrincipal),
    repaymentRate: principal > 0 ? paidPrincipal / principal : 0,
    isEstimated: explicitPaidMonths === null,
  };
}

/**
 * `confirmedPayment` must already be linked to this installment by the caller. Its date
 * may fall in the next month when the actual withdrawal was delayed.
 */
export function getLoanMonthlyPayment(
  entry: LedgerEntry,
  monthKey: string,
  today: string,
  confirmedPayment?: ConfirmedLoanPayment,
): (LoanMonthlyPayment & { actualDate: string | null }) | null {
  if (!entry.loan) return null;
  const firstMonth = getLoanScheduleStartDate(entry).slice(0, 7);
  const monthDistance = getMonthDistance(firstMonth, monthKey);
  if (monthDistance < 0) return null;

  const totalMonths = getAmortizedPaymentMonths(entry);
  const installmentNumber = totalMonths === null ? null : monthDistance + 1;
  if (totalMonths !== null && monthDistance >= totalMonths) return null;

  const dueDate = getLoanPaymentDate(monthKey, getLoanPaymentDay(entry));
  if (entry.endDate && dueDate > entry.endDate) return null;

  const totalAmount = Math.max(0, confirmedPayment?.amount ?? entry.amount);
  const principal = Math.max(0, entry.loan.principalAmount);
  const principalAmount = totalMonths === null
    ? 0
    : Math.min(
      totalAmount,
      getLoanPaidPrincipal(principal, totalMonths, monthDistance + 1)
        - getLoanPaidPrincipal(principal, totalMonths, monthDistance),
    );
  const explicitPaidMonths = getExplicitPaidMonths(entry, totalMonths);

  return {
    monthKey,
    dueDate,
    actualDate: confirmedPayment?.date ?? null,
    installmentNumber,
    principalAmount,
    interestAmount: totalAmount - principalAmount,
    totalAmount,
    isPaid: confirmedPayment
      ? confirmedPayment.date <= today
      : explicitPaidMonths !== null && explicitPaidMonths >= monthDistance + 1,
  };
}

function getAmortizedPaymentMonths(entry: LedgerEntry) {
  const loan = entry.loan;
  if (!loan || loan.loanKind === "credit-line" || !loan.totalPaymentMonths) return null;
  const totalMonths = Math.floor(loan.totalPaymentMonths);
  return Number.isFinite(totalMonths) && totalMonths > 0 ? totalMonths : null;
}

function getExplicitPaidMonths(entry: LedgerEntry, totalMonths: number | null) {
  const paidMonths = entry.loan?.paidPaymentCount;
  if (paidMonths === undefined || !Number.isFinite(paidMonths)) return null;
  return clamp(Math.floor(paidMonths), 0, totalMonths ?? Number.MAX_SAFE_INTEGER);
}

function getLoanPaidMonths(
  firstDueDate: string,
  today: string,
  totalMonths: number,
  paymentDay: number,
) {
  if (today < firstDueDate) return 0;
  const todayMonth = today.slice(0, 7);
  const monthDistance = getMonthDistance(firstDueDate.slice(0, 7), todayMonth);
  const currentDueDate = getLoanPaymentDate(todayMonth, paymentDay);
  return clamp(monthDistance + (currentDueDate <= today ? 1 : 0), 0, totalMonths);
}

function getLoanPaidPrincipal(principal: number, totalMonths: number, paidMonths: number) {
  return Math.min(
    principal,
    Math.floor((principal / totalMonths) * clamp(paidMonths, 0, totalMonths)),
  );
}

function getLoanPaymentDate(monthKey: string, paymentDay: number) {
  const [year, month] = monthKey.split("-").map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthKey}-${String(Math.min(paymentDay, lastDay)).padStart(2, "0")}`;
}

function addMonths(monthKey: string, amount: number) {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(year, month - 1 + amount, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getMonthDistance(startMonth: string, endMonth: string) {
  const [startYear, start] = startMonth.split("-").map(Number);
  const [endYear, end] = endMonth.split("-").map(Number);
  return (endYear - startYear) * 12 + (end - start);
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}
