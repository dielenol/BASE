import { PublicHttpError } from "@/lib/errors";
import type { LedgerEntry } from "@/modules/ledger/domain";
import { calculateLoanMonthlyAmount } from "@/modules/ledger/loan-calculations";
import { preserveLoanPrepayments } from "@/modules/ledger/loan-prepayments";

/** Keep loan metadata and the editable ledger amount/day as one persisted value. */
export function normalizeLoanEntryInput<T extends Partial<LedgerEntry>>(input: T, before?: LedgerEntry): T {
  input = preserveLoanPrepayments(input, before);
  const loan = input.loan === undefined ? before?.loan : input.loan;
  if (!loan) return input;
  const merged = { ...before, ...input };
  const automatic = loan.repaymentMethod === "equal-principal" && loan.loanKind !== "credit-line";
  const calculated = loan.repaymentMethod ? calculateLoanMonthlyAmount(loan) : null;
  const amount = automatic ? calculated ?? 0 : input.amount ?? input.loan?.monthlyPaymentAmount ?? before?.amount ?? loan.monthlyPaymentAmount;
  const day = input.occurrenceDay !== undefined
    ? input.occurrenceDay ?? Number(merged.date?.slice(8, 10))
    : input.loan?.paymentDay ?? before?.occurrenceDay ?? loan.paymentDay ?? Number(merged.date?.slice(8, 10));
  if ((!automatic && input.amount !== undefined && input.loan && input.amount !== input.loan.monthlyPaymentAmount) ||
    (input.occurrenceDay != null && input.loan?.paymentDay != null && input.occurrenceDay !== input.loan.paymentDay)) {
    throw new PublicHttpError(400, "INCONSISTENT_LOAN", "원장과 대출의 납입 금액·날짜가 같아야 합니다.");
  }
  if (loan.repaymentMethod && (loan.loanKind === "credit-line" || calculated === null || amount > 2_147_483_647 ||
    (loan.repaymentMethod === "equal-payment" && loan.principalAmount > 0 &&
      loan.totalPaymentMonths! > 1 && amount <= Math.round(loan.principalAmount * loan.annualInterestRate / 100 / 12)))) {
    throw new PublicHttpError(400, "INVALID_LOAN_TERMS", "원금·금리·상환 기간을 확인하고 월 납입액을 첫 회차 이자보다 크게 입력해주세요.");
  }
  if (automatic && input.loan === undefined && input.amount !== undefined && input.amount !== before?.amount) {
    throw new PublicHttpError(400, "AUTOMATIC_LOAN_PAYMENT", "원금균등상환 금액은 자동 계산됩니다. 대출 화면에서 원금·금리·기간을 수정해주세요.");
  }
  if (merged.kind !== "expense" || merged.cadence !== "fixed" || merged.repeat !== "monthly" ||
    (loan.loanKind !== "credit-line" && (!loan.totalPaymentMonths || (!automatic && loan.principalAmount > 0 && amount <= 0)))) {
    throw new PublicHttpError(400, "INVALID_LOAN_SCHEDULE", "대출은 매월 고정 지출로 등록하고 상환 기간과 월 납입액을 입력해주세요.");
  }
  return { ...input, amount, occurrenceDay: day, loan: { ...loan, monthlyPaymentAmount: amount, paymentDay: day } };
}
