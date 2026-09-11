import { PublicHttpError } from "@/lib/errors";
import type { LedgerEntry } from "@/modules/ledger/domain";

/** Keep loan metadata and the editable ledger amount/day as one persisted value. */
export function normalizeLoanEntryInput<T extends Partial<LedgerEntry>>(input: T, before?: LedgerEntry): T {
  const loan = input.loan === undefined ? before?.loan : input.loan;
  if (!loan) return input;
  const merged = { ...before, ...input };
  const amount = input.amount ?? input.loan?.monthlyPaymentAmount ?? before?.amount ?? loan.monthlyPaymentAmount;
  const day = input.occurrenceDay !== undefined
    ? input.occurrenceDay ?? Number(merged.date?.slice(8, 10))
    : input.loan?.paymentDay ?? before?.occurrenceDay ?? loan.paymentDay ?? Number(merged.date?.slice(8, 10));
  if ((input.amount !== undefined && input.loan && input.amount !== input.loan.monthlyPaymentAmount) ||
    (input.occurrenceDay != null && input.loan?.paymentDay != null && input.occurrenceDay !== input.loan.paymentDay)) {
    throw new PublicHttpError(400, "INCONSISTENT_LOAN", "원장과 대출의 납입 금액·날짜가 같아야 합니다.");
  }
  if (merged.kind !== "expense" || merged.cadence !== "fixed" || merged.repeat !== "monthly" ||
    (loan.loanKind !== "credit-line" && (!loan.totalPaymentMonths || (loan.principalAmount > 0 && amount <= 0)))) {
    throw new PublicHttpError(400, "INVALID_LOAN_SCHEDULE", "대출은 매월 고정 지출로 등록하고 상환 기간과 월 납입액을 입력해주세요.");
  }
  return { ...input, amount, occurrenceDay: day, loan: { ...loan, monthlyPaymentAmount: amount, paymentDay: day } };
}
