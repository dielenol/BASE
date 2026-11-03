import { getNextKoreanBankingDay } from "@/lib/korean-business-day";
import type { LedgerEntry, LoanDetails, LoanMonthlyPayment, LoanPrepayment } from "./domain";

export const MAX_LOAN_PAYMENT_MONTHS = 1_200;

type LoanTerms = Pick<LoanDetails, "principalAmount" | "annualInterestRate" | "totalPaymentMonths" | "repaymentMethod">;
export type LoanInstallment = Pick<LoanMonthlyPayment, "principalAmount" | "interestAmount" | "totalAmount">;

/** Monthly-rate estimate in whole won; the last installment settles rounding residue. */
export function calculateLoanMonthlyAmount(loan: LoanTerms): number | null {
  const { principalAmount: principal, annualInterestRate, totalPaymentMonths: months } = loan;
  if (!months || !Number.isInteger(months) || months < 1 || months > MAX_LOAN_PAYMENT_MONTHS ||
    !Number.isSafeInteger(principal) || principal < 0 ||
    !Number.isFinite(annualInterestRate) || annualInterestRate < 0 || annualInterestRate > 100) return null;
  const rate = annualInterestRate / 100 / 12;
  if (loan.repaymentMethod === "equal-principal") {
    return getLoanPaidPrincipal(principal, months, 1) + Math.round(principal * rate);
  }
  // log1p/expm1 remain stable for very small non-zero interest rates.
  const payment = rate === 0 ? principal / months : principal * rate / -Math.expm1(-months * Math.log1p(rate));
  return principal === 0 ? 0 : Math.max(1, Math.round(payment));
}

export function buildLoanRepaymentSchedule(loan: LoanDetails, monthlyAmount = loan.monthlyPaymentAmount): LoanInstallment[] | null {
  if (!loan.repaymentMethod || loan.loanKind === "credit-line" || calculateLoanMonthlyAmount(loan) === null) return null;
  const months = loan.totalPaymentMonths!;
  const rate = loan.annualInterestRate / 100 / 12;
  let remaining = loan.principalAmount;
  const schedule: LoanInstallment[] = [];
  for (let index = 0; index < months; index += 1) {
    const interestAmount = Math.round(remaining * rate);
    const principalAmount = loan.repaymentMethod === "equal-principal"
      ? getLoanPaidPrincipal(loan.principalAmount, months, index + 1) - getLoanPaidPrincipal(loan.principalAmount, months, index)
      : index === months - 1 ? remaining : Math.min(remaining, Math.max(0, monthlyAmount - interestAmount));
    schedule.push({ principalAmount, interestAmount, totalAmount: principalAmount + interestAmount });
    remaining -= principalAmount;
  }
  return schedule;
}

/** Apply extra principal after that day's regular payment, preserving past installments and maturity. */
export function buildLoanEntrySchedule(entry: LedgerEntry): LoanInstallment[] | null {
  if (!entry.loan) return null;
  const loan = entry.loan;
  const months = getAmortizedPaymentMonths(entry);
  if (months === null || months > MAX_LOAN_PAYMENT_MONTHS) return null;
  let schedule = buildLoanRepaymentSchedule(loan, entry.amount);
  if (!schedule) {
    if (!loan.prepayments?.length) return null;
    schedule = Array.from({ length: months }, (_, index) => {
      const principalAmount = Math.min(entry.amount,
        getLoanPaidPrincipal(loan.principalAmount, months, index + 1) - getLoanPaidPrincipal(loan.principalAmount, months, index));
      return { principalAmount, interestAmount: entry.amount - principalAmount, totalAmount: entry.amount };
    });
  }
  let prepaid = 0;
  let repaymentMethod = loan.repaymentMethod;
  for (const payment of loan.prepayments ?? []) {
    const cutoff = getLoanPrepaymentAppliedAfterPaymentCount(entry, payment) ?? 0;
    const paidPrincipal = schedule.slice(0, cutoff).reduce((sum, row) => sum + row.principalAmount, 0);
    prepaid += payment.principalAmount;
    repaymentMethod = loan.repaymentMethod ?? payment.repaymentMethod ?? repaymentMethod;
    const remaining = Math.max(0, loan.principalAmount - paidPrincipal - prepaid);
    const remainingMonths = months - cutoff;
    if (remainingMonths <= 0) continue;
    if (remaining === 0) {
      schedule.splice(cutoff, remainingMonths, ...Array.from({ length: remainingMonths }, () =>
        ({ principalAmount: 0, interestAmount: 0, totalAmount: 0 })));
      continue;
    }
    const terms = { ...loan, principalAmount: remaining, totalPaymentMonths: remainingMonths,
      repaymentMethod: repaymentMethod ?? "equal-payment" as const };
    let monthlyAmount = calculateLoanMonthlyAmount(terms);
    if (monthlyAmount !== null && terms.repaymentMethod === "equal-payment") {
      // Preserve smaller custom installments and their final balloon payment.
      // A partial repayment must not increase the next regular installment.
      const reducedCurrentAmount = Math.max(1, Math.round(schedule[cutoff].totalAmount *
        remaining / (remaining + payment.principalAmount)));
      monthlyAmount = Math.min(monthlyAmount, reducedCurrentAmount);
    }
    const future = monthlyAmount === null ? null : buildLoanRepaymentSchedule(terms, monthlyAmount);
    if (future) schedule.splice(cutoff, remainingMonths, ...future);
  }
  return schedule;
}

export function getLoanScheduledPaidMonths(entry: LedgerEntry, date: string) {
  const months = getAmortizedPaymentMonths(entry);
  if (months === null) return null;
  const firstDueDate = getLoanScheduleStartDate(entry);
  const paymentDay = getLoanPaymentDay(entry);
  const eligibleThrough = entry.endDate && entry.endDate < date ? entry.endDate : date;
  let count = getLoanPaidMonths(firstDueDate, eligibleThrough, months, paymentDay);
  // Eligibility is contractual; settlement still advances after an end date when
  // the final eligible installment was moved to the next banking day.
  while (count > 0 && getNextKoreanBankingDay(getLoanPaymentDate(
    addMonths(firstDueDate.slice(0, 7), count - 1), paymentDay,
  )) > date) count -= 1;
  return count;
}

/** Missing cutoffs belong to persisted pre-banking-day history and keep its original schedule. */
export function getLoanPrepaymentAppliedAfterPaymentCount(entry: LedgerEntry, payment: LoanPrepayment) {
  const months = getAmortizedPaymentMonths(entry);
  if (months === null) return null;
  return payment.appliedAfterPaymentCount === undefined
    ? getLoanPaidMonths(getLoanScheduleStartDate(entry), payment.date, months, getLoanPaymentDay(entry))
    : clamp(payment.appliedAfterPaymentCount, 0, months);
}

function prepaidPrincipal(entry: LedgerEntry, date: string) {
  return (entry.loan?.prepayments ?? []).filter((payment) => payment.date <= date)
    .reduce((sum, payment) => sum + payment.principalAmount, 0);
}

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

/** Allow settlement through the rolled final eligible installment, without extending the contract. */
export function getLoanPrepaymentEndDate(entry: LedgerEntry) {
  if (!entry.endDate || !entry.loan) return entry.endDate;
  const first = getLoanScheduleStartDate(entry);
  const day = getLoanPaymentDay(entry);
  const count = getLoanPaidMonths(first, entry.endDate,
    getAmortizedPaymentMonths(entry) ?? Number.MAX_SAFE_INTEGER, day);
  if (count === 0) return entry.endDate;
  const lastDue = getNextKoreanBankingDay(getLoanPaymentDate(addMonths(first.slice(0, 7), count - 1), day));
  return lastDue > entry.endDate ? lastDue : entry.endDate;
}

export function buildLoanSummary(entry: LedgerEntry, today: string) {
  if (!entry.loan) return null;
  const principal = Math.max(0, entry.loan.principalAmount);
  const totalMonths = getAmortizedPaymentMonths(entry);
  if (totalMonths === null) {
    const paidPrincipal = clamp((entry.loan.paidPrincipalAmount ?? 0) + prepaidPrincipal(entry, today), 0, principal);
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
  const historicalCutoff = Math.max(0, ...(entry.loan.prepayments ?? [])
    .filter((payment) => payment.date <= today)
    .map((payment) => getLoanPrepaymentAppliedAfterPaymentCount(entry, payment) ?? 0));
  const elapsedPaidMonths = explicitPaidMonths ?? Math.max(getLoanScheduledPaidMonths(entry, today)!, historicalCutoff);
  const monthlyAmount = Math.max(0, entry.amount);
  // A historical summary must not include later prepayments, even in its remaining interest estimate.
  const schedule = buildLoanEntrySchedule({ ...entry, loan: { ...entry.loan,
    prepayments: entry.loan.prepayments?.filter((payment) => payment.date <= today) } });
  const paidMonths = schedule && entry.loan.prepayments?.some((payment) => payment.date <= today)
    ? Math.min(elapsedPaidMonths, schedule.findLastIndex((payment) => payment.totalAmount > 0) + 1)
    : elapsedPaidMonths;
  const regularPaidPrincipal = schedule ? schedule.slice(0, paidMonths).reduce((sum, payment) => sum + payment.principalAmount, 0) : Math.min(
    getLoanPaidPrincipal(principal, totalMonths, paidMonths),
    monthlyAmount * paidMonths,
  );
  const paidPrincipal = Math.min(principal, regularPaidPrincipal + prepaidPrincipal(entry, today));
  const remainingPrincipal = Math.max(0, principal - paidPrincipal);
  const interestIncludedRemainingBalance = schedule
    ? schedule.slice(paidMonths).reduce((sum, payment) => sum + payment.totalAmount, 0)
    : monthlyAmount * (totalMonths - paidMonths);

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
 * Without a linked transaction or manual count, reflect payments by their due date.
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

  const contractualDate = getLoanPaymentDate(monthKey, getLoanPaymentDay(entry));
  if (entry.endDate && contractualDate > entry.endDate) return null;
  const dueDate = getNextKoreanBankingDay(contractualDate);

  if (totalMonths === null && entry.loan.prepayments?.length &&
    (entry.loan.paidPrincipalAmount ?? 0) + entry.loan.prepayments.filter((payment) => payment.date <
      (payment.appliedAfterPaymentCount === undefined ? contractualDate : dueDate))
      .reduce((sum, payment) => sum + payment.principalAmount, 0) >= entry.loan.principalAmount) return null;
  const scheduledPayment = buildLoanEntrySchedule(entry)?.[monthDistance];
  if (scheduledPayment?.totalAmount === 0 && entry.loan.prepayments?.length) return null;
  const totalAmount = Math.max(0, confirmedPayment?.amount ?? scheduledPayment?.totalAmount ?? entry.amount);
  const principal = Math.max(0, entry.loan.principalAmount);
  const principalAmount = totalMonths === null
    ? 0
    : Math.min(
      totalAmount,
      scheduledPayment?.principalAmount ?? (getLoanPaidPrincipal(principal, totalMonths, monthDistance + 1)
        - getLoanPaidPrincipal(principal, totalMonths, monthDistance)),
    );
  const explicitPaidMonths = getExplicitPaidMonths(entry, totalMonths);

  return {
    monthKey,
    contractualDate,
    dueDate,
    actualDate: confirmedPayment?.date ?? null,
    installmentNumber,
    principalAmount,
    interestAmount: totalAmount - principalAmount,
    totalAmount,
    paymentBasis: confirmedPayment ? "transaction" : explicitPaidMonths !== null ? "manual" : "schedule",
    isPaid: confirmedPayment
      ? confirmedPayment.date <= today
      : explicitPaidMonths !== null ? explicitPaidMonths >= monthDistance + 1 : dueDate <= today,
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
  if (paidMonths >= totalMonths) return principal;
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
