import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";
import { dateKeySchema } from "@/lib/validation";
import type { LedgerEntry, LoanPrepayment } from "@/modules/ledger/domain";
import { buildLoanSummary, calculateLoanMonthlyAmount, getLoanScheduledPaidMonths, getLoanPrepaymentAppliedAfterPaymentCount, getLoanPrepaymentEndDate, MAX_LOAN_PAYMENT_MONTHS } from "@/modules/ledger/loan-calculations";

const money = z.number().int().nonnegative().max(2_147_483_647);
export const loanPrepaymentSchema = z.object({
  id: z.string().uuid(),
  date: dateKeySchema,
  principalAmount: money.positive(),
  interestAmount: money,
  feeAmount: money,
  recordExpense: z.boolean().optional(),
  repaymentMethod: z.enum(["equal-payment", "equal-principal"]).optional(),
}).refine((payment) => payment.principalAmount + payment.interestAmount + payment.feeAmount <= 2_147_483_647,
  { message: "총 상환액은 2,147,483,647원 이하여야 합니다." });

// Accepted only for round-tripping stored loan details. The add command derives
// this server-owned value itself, and ordinary edits preserve trusted history.
export const storedLoanPrepaymentSchema = loanPrepaymentSchema.and(z.object({
  appliedAfterPaymentCount: z.number().int().min(0).max(MAX_LOAN_PAYMENT_MONTHS).optional(),
}));

export type LoanPrepaymentInput = z.input<typeof loanPrepaymentSchema>;

export function prepareLoanPrepayment(entry: LedgerEntry, input: LoanPrepaymentInput, today: string): LoanPrepayment {
  const payment = loanPrepaymentSchema.parse(input);
  const loan = entry.loan;
  if (!loan) throw new PublicHttpError(400, "NOT_A_LOAN", "대출 항목에서만 중도상환을 기록할 수 있습니다.");
  const history = loan.prepayments ?? [];
  if (history.length >= 500) throw new PublicHttpError(400, "PREPAYMENT_LIMIT", "대출별 중도상환 기록은 500건까지 저장할 수 있습니다.");
  const endDate = getLoanPrepaymentEndDate(entry);
  if (payment.date < entry.date || payment.date > today || (endDate && payment.date > endDate) ||
    (history.at(-1) && payment.date < history.at(-1)!.date)) {
    throw new PublicHttpError(400, "INVALID_PREPAYMENT_DATE", "대출 시작일과 마지막 중도상환일 이후, 오늘까지의 상환일을 입력해주세요. 종료된 대출은 마지막 납입일까지만 기록할 수 있습니다.");
  }
  const scheduledCutoff = getLoanScheduledPaidMonths(entry, payment.date);
  const cutoff = scheduledCutoff === null ? null : Math.max(scheduledCutoff,
    ...history.map((event) => getLoanPrepaymentAppliedAfterPaymentCount(entry, event) ?? 0));
  if (cutoff !== null && (loan.totalPaymentMonths ?? 0) > MAX_LOAN_PAYMENT_MONTHS) {
    throw new PublicHttpError(400, "INVALID_LOAN_TERMS", "중도상환 계산은 1,200개월 이하 대출에서 지원합니다.");
  }
  if (cutoff !== null && loan.paidPaymentCount !== undefined && loan.paidPaymentCount !== cutoff) {
    throw new PublicHttpError(400, "LOAN_PAYMENT_COUNT_MISMATCH", `중도상환일 기준 납입 회차는 ${cutoff}회입니다. 대출 수정에서 확인한 납입 회차를 맞추거나 상환일을 확인해주세요.`);
  }
  const remaining = buildLoanSummary(entry, payment.date)!.remainingPrincipal;
  if (payment.principalAmount > remaining) {
    throw new PublicHttpError(400, "PREPAYMENT_EXCEEDS_BALANCE", "상환 원금은 상환일 기준 남은 원금을 초과할 수 없습니다.");
  }
  if (cutoff !== null && payment.principalAmount < remaining) {
    const method = loan.repaymentMethod ?? payment.repaymentMethod ?? history.at(-1)?.repaymentMethod;
    if (!method || calculateLoanMonthlyAmount({ ...loan, repaymentMethod: method,
      principalAmount: remaining - payment.principalAmount, totalPaymentMonths: loan.totalPaymentMonths! - cutoff }) === null) {
      throw new PublicHttpError(400, "INVALID_LOAN_TERMS", "일부 상환 이후의 상환 방식을 선택하고 금리와 남은 상환 기간을 확인해주세요.");
    }
  }
  return { ...payment, appliedAfterPaymentCount: cutoff ?? 0 };
}

/** Ordinary edits cannot erase events or rewrite the financial history on which they depend. */
export function preserveLoanPrepayments<T extends Partial<LedgerEntry>>(input: T, before?: LedgerEntry): T {
  const history = before?.loan?.prepayments;
  if (!history?.length) {
    if (input.loan?.prepayments?.length) {
      throw new PublicHttpError(400, "PREPAYMENT_COMMAND_REQUIRED", "중도상환 화면에서 상환 기록을 추가해주세요.");
    }
    return input;
  }
  if (input.loan === null) throw new PublicHttpError(400, "LOAN_HISTORY_LOCKED", "중도상환 기록이 있는 대출의 원금·일정은 변경할 수 없습니다. 최근 상환부터 취소한 뒤 수정해주세요.");
  const loan = input.loan ?? before!.loan!;
  const next = { ...before!, ...input, loan };
  const loanFields = ["loanKind", "repaymentMethod", "principalAmount", "annualInterestRate", "totalPaymentMonths",
    "monthlyPaymentAmount", "paymentDay", "paidPrincipalAmount"] as const;
  const entryFields = ["amount", "date", "occurrenceDay", "endDate", "repeat", "kind", "cadence"] as const;
  if (loanFields.some((key) => key === "loanKind"
    ? (loan[key] ?? "amortized") !== (before!.loan![key] ?? "amortized")
    : loan[key] !== before!.loan![key]) ||
    entryFields.some((key) => (next[key] ?? null) !== (before![key] ?? null))) {
    throw new PublicHttpError(400, "LOAN_HISTORY_LOCKED", "중도상환 기록이 있는 대출의 원금·일정은 변경할 수 없습니다. 최근 상환부터 취소한 뒤 수정해주세요.");
  }
  const minimum = getLoanPrepaymentAppliedAfterPaymentCount(before!, history.at(-1)!);
  if (minimum !== null && loan.paidPaymentCount !== undefined && loan.paidPaymentCount < minimum) {
    throw new PublicHttpError(400, "LOAN_PAYMENT_COUNT_MISMATCH", `중도상환 이전의 납입 회차(${minimum}회)보다 작게 변경할 수 없습니다.`);
  }
  return { ...input, loan: { ...loan, prepayments: history } };
}
