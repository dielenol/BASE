import { describe, expect, it } from "vitest";

import { buildCashflowProjection } from "./cashflow";
import { EMPTY_LEDGER_STATE, getLedgerReconciliation, getOccurrences, type LedgerEntry, type LoanPrepayment } from "./domain";
import { normalizeLoanEntryInput } from "./entry-consistency";
import { buildLoanEntrySchedule, buildLoanSummary, calculateLoanMonthlyAmount, getLoanMonthlyPayment, getLoanScheduleEndDate } from "./loan-calculations";
import { loanPrepaymentSchema, prepareLoanPrepayment } from "./loan-prepayments";

const entry: LedgerEntry = {
  id: "loan", title: "주택 대출", date: "2026-01-15", occurrenceDay: 15, amount: 112_000,
  kind: "expense", cadence: "fixed", category: "대출", repeat: "monthly", account: "은행",
  paymentMethod: "bank-account", settled: true,
  loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 1_200_000,
    annualInterestRate: 12, totalPaymentMonths: 12, monthlyPaymentAmount: 112_000, paymentDay: 15 },
};
const payment: LoanPrepayment = { id: "11111111-1111-4111-8111-111111111111", date: "2026-02-20",
  principalAmount: 400_000, interestAmount: 1_200, feeAmount: 2_000 };
const withPayment = (loan = entry, extra = payment): LedgerEntry => ({ ...loan, loan: {
  ...loan.loan!, prepayments: [...(loan.loan!.prepayments ?? []), extra],
} });

describe("early principal repayment", () => {
  it.each(["equal-payment", "equal-principal"] as const)("preserves history and maturity while reducing future %s payments", (repaymentMethod) => {
    const terms = { ...entry.loan!, repaymentMethod };
    const amount = calculateLoanMonthlyAmount(terms)!;
    const original = { ...entry, amount, loan: { ...terms, monthlyPaymentAmount: amount } };
    const adjusted = withPayment(original);
    const before = buildLoanEntrySchedule(original)!;
    const after = buildLoanEntrySchedule(adjusted)!;
    expect(after).toHaveLength(12);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[2].totalAmount).toBeLessThan(before[2].totalAmount);
    expect(after.reduce((sum, row) => sum + row.principalAmount, payment.principalAmount)).toBe(1_200_000);
    expect(getLoanScheduleEndDate(adjusted)).toBe("2026-12-15");
    expect(buildLoanSummary(adjusted, "2026-02-19")).toEqual(buildLoanSummary(original, "2026-02-19"));
    expect(buildLoanSummary(adjusted, "2026-12-31")).toMatchObject({ remainingPrincipal: 0, remainingInterestAmount: 0 });
  });

  it("only principal reduces the balance, and recalculates installments in whole won", () => {
    const adjusted = withPayment();
    expect(buildLoanSummary(adjusted, payment.date)).toMatchObject({ paidMonths: 2, paidPrincipal: 600_000,
      remainingPrincipal: 600_000, remainingInterestAmount: 33_000, interestIncludedRemainingBalance: 633_000 });
    expect(getLoanMonthlyPayment(adjusted, "2026-03", payment.date)).toMatchObject({ principalAmount: 60_000, interestAmount: 6_000, totalAmount: 66_000 });
    expect(getLoanMonthlyPayment(adjusted, "2026-12", payment.date)).toMatchObject({ principalAmount: 60_000, interestAmount: 600 });
  });

  it.each([20_000, 12_001])("reduces a custom monthly payment of %i while retaining its final balance settlement", (amount) => {
    const original = normalizeLoanEntryInput({ ...entry, amount,
      loan: { ...entry.loan!, repaymentMethod: "equal-payment" as const, monthlyPaymentAmount: amount } });
    const extra = prepareLoanPrepayment(original, { ...payment, principalAmount: 100_000 }, payment.date);
    const adjusted = withPayment(original, extra);
    const before = buildLoanEntrySchedule(original)!;
    const after = buildLoanEntrySchedule(adjusted)!;
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after.slice(2, -1).every((row) => row.totalAmount < amount)).toBe(true);
    expect(after.at(-1)!.totalAmount).toBeGreaterThan(after[2].totalAmount);
    expect(after.at(-1)!.totalAmount).toBeLessThan(before.at(-1)!.totalAmount);
    expect(after.reduce((sum, row) => sum + row.principalAmount, extra.principalAmount)).toBe(1_200_000);
    expect(getLoanScheduleEndDate(adjusted)).toBe("2026-12-15");
    expect(buildLoanSummary(adjusted, "2026-12-31")?.remainingPrincipal).toBe(0);
    const another = { ...payment, id: "22222222-2222-4222-8222-222222222222", date: "2026-03-20", principalAmount: 100_000 };
    const twice = withPayment(adjusted, prepareLoanPrepayment(adjusted, another, another.date));
    expect(getLoanMonthlyPayment(twice, "2026-04", another.date)!.totalAmount).toBeLessThan(after[3].totalAmount);
    expect(buildLoanEntrySchedule(twice)!.reduce((sum, row) => sum + row.principalAmount, 200_000)).toBe(1_200_000);
  });

  it("applies multiple same-day payments without rewriting earlier payments", () => {
    const twice = withPayment(withPayment(), { ...payment, id: "22222222-2222-4222-8222-222222222222", principalAmount: 100_001 });
    expect(buildLoanEntrySchedule(twice)).toEqual(buildLoanEntrySchedule(withPayment(entry, { ...payment, principalAmount: 500_001 })));
    expect(buildLoanEntrySchedule(twice)!.reduce((sum, row) => sum + row.principalAmount, 500_001)).toBe(1_200_000);
    expect(buildLoanSummary(twice, payment.date)?.remainingPrincipal).toBe(499_999);
  });

  it("treats a same-day regular payment as paid before a full payoff", () => {
    const sameDay = withPayment(entry, { ...payment, date: "2026-02-15", principalAmount: 1_000_000 });
    expect(buildLoanSummary(sameDay, "2026-02-15")?.remainingPrincipal).toBe(0);
    expect(getLoanMonthlyPayment(sameDay, "2026-02", "2026-02-15")?.totalAmount).toBe(111_000);
    expect(getLoanMonthlyPayment(sameDay, "2026-03", "2026-03-15")).toBeNull();
    expect(getOccurrences([sameDay], "2026-03-01", "2027-12-31")).toEqual([]);
    expect(buildLoanSummary(sameDay, "2026-12-31")?.paidMonths).toBe(2);
    const beforeDue = withPayment(entry, { ...payment, date: "2026-02-14", principalAmount: 1_100_000 });
    expect(getLoanMonthlyPayment(beforeDue, "2026-02", "2026-02-15")).toBeNull();
    expect(buildLoanSummary(beforeDue, "2026-02-14")?.remainingPrincipal).toBe(0);
  });

  it("handles repayment before the first payment and leap-year month-end", () => {
    const monthEnd = { ...entry, date: "2028-02-01", occurrenceDay: 31 };
    const beforeDue = withPayment(monthEnd, { ...payment, date: "2028-02-28" });
    expect(buildLoanSummary(beforeDue, "2028-02-28")).toMatchObject({ paidMonths: 0, remainingPrincipal: 800_000 });
    const onDue = withPayment(monthEnd, { ...payment, date: "2028-02-29" });
    expect(getLoanMonthlyPayment(onDue, "2028-02", "2028-02-29")?.totalAmount).toBe(112_000);
    expect(getLoanMonthlyPayment(onDue, "2028-03", "2028-03-31")?.totalAmount).toBeLessThan(111_000);
  });

  it("preserves legacy installments and requires a method for prospective recalculation", () => {
    const legacy = { ...entry, loan: { ...entry.loan!, repaymentMethod: undefined } };
    expect(() => prepareLoanPrepayment(legacy, payment, payment.date)).toThrow("상환 방식");
    const saved = withPayment(legacy, prepareLoanPrepayment(legacy, { ...payment, repaymentMethod: "equal-payment" }, payment.date));
    expect(buildLoanEntrySchedule(saved)!.slice(0, 2).map((row) => row.totalAmount)).toEqual([112_000, 112_000]);
    expect(buildLoanEntrySchedule(saved)![2].totalAmount).toBe(63_349);
    expect(buildLoanEntrySchedule(saved)!.reduce((sum, row) => sum + row.principalAmount, 400_000)).toBe(1_200_000);
    expect(prepareLoanPrepayment(legacy, { ...payment, principalAmount: 1_000_000 }, payment.date)).toBeDefined();
  });

  it("supports credit-line principal without inventing monthly interest changes", () => {
    const credit = { ...entry, amount: 8_000, loan: { ...entry.loan!, loanKind: "credit-line" as const,
      repaymentMethod: undefined, paidPrincipalAmount: 200_000, monthlyPaymentAmount: 8_000 } };
    const partial = withPayment(credit);
    expect(buildLoanSummary(partial, payment.date)).toMatchObject({ remainingPrincipal: 600_000, paidMonths: null });
    expect(getLoanMonthlyPayment(partial, "2026-03", payment.date)?.interestAmount).toBe(8_000);
    const full = withPayment(partial, { ...payment, date: "2026-03-15", principalAmount: 600_000 });
    expect(getLoanMonthlyPayment(full, "2026-03", "2026-03-15")?.totalAmount).toBe(8_000);
    expect(getLoanMonthlyPayment(full, "2026-04", "2026-03-15")).toBeNull();
    expect(buildLoanSummary(full, "2026-03-15")?.remainingPrincipal).toBe(0);
  });
});

describe("prepayment validation and financial history", () => {
  it("rejects excessive principal, invalid dates, amounts and mismatched manual counts", () => {
    for (const invalid of [{ principalAmount: 0 }, { principalAmount: -1 }, { feeAmount: -1 }, { interestAmount: 0.5 },
      { principalAmount: 2_147_483_647, feeAmount: 1 }]) {
      expect(loanPrepaymentSchema.safeParse({ ...payment, ...invalid }).success).toBe(false);
    }
    expect(() => prepareLoanPrepayment(entry, { ...payment, principalAmount: 1_000_001 }, payment.date)).toThrow("초과");
    for (const date of ["2025-12-31", "2026-02-21"]) expect(() => prepareLoanPrepayment(entry, { ...payment, date }, payment.date)).toThrow("상환일");
    expect(() => prepareLoanPrepayment(withPayment(), { ...payment, date: "2026-02-19" }, payment.date)).toThrow("마지막 중도상환일");
    const manual = { ...entry, loan: { ...entry.loan!, paidPaymentCount: 0 } };
    expect(() => prepareLoanPrepayment(manual, payment, payment.date)).toThrow("2회");
    expect(prepareLoanPrepayment({ ...manual, loan: { ...manual.loan, paidPaymentCount: 2 } }, payment, payment.date)).toEqual({ ...payment, appliedAfterPaymentCount: 2 });
  });

  it("retains server history on stale edits and locks original financial conditions", () => {
    const saved = withPayment();
    expect(normalizeLoanEntryInput({ title: "수정", loan: entry.loan }, saved).loan?.prepayments).toEqual([payment]);
    expect(normalizeLoanEntryInput({ loan: { ...entry.loan!, paidPaymentCount: 3 } }, saved).loan?.paidPaymentCount).toBe(3);
    for (const patch of [{ loan: null }, { amount: 1 }, { date: "2026-01-16" }, { endDate: "2026-02-20" },
      { loan: { ...entry.loan!, principalAmount: 2_000_000 } }]) {
      expect(() => normalizeLoanEntryInput(patch, saved)).toThrow("변경할 수 없습니다");
    }
    expect(() => normalizeLoanEntryInput({ loan: { ...entry.loan!, paidPaymentCount: 1 } }, saved)).toThrow("작게");
    expect(() => normalizeLoanEntryInput(saved)).toThrow("중도상환 화면");
  });
});

describe("prepayment outflows", () => {
  it("counts expense once in the ledger and cash flow without replacing a regular installment", () => {
    const sameDay = withPayment(entry, { ...payment, date: "2026-02-15", principalAmount: 111_000, interestAmount: 0, feeAmount: 0 });
    const { occurrences, matches, reviews } = getLedgerReconciliation([sameDay], "2026-02-01", "2026-02-28");
    expect(matches).toEqual([]);
    expect(reviews).toEqual([]);
    expect(occurrences).toHaveLength(2);
    expect(new Set(occurrences.map((row) => row.sourceId)).size).toBe(2);
    const result = buildCashflowProjection({ state: { ...EMPTY_LEDGER_STATE, entries: [sameDay], cashReserve: 1_000_000 },
      items: [], startDate: "2026-02-01", endDate: "2026-02-28" });
    expect(result.summary.cashExpense).toBe(222_000);
    expect(result.rows).toHaveLength(2);
  });

  it("omits the synthetic expense when the withdrawal was already recorded", () => {
    const adjusted = withPayment(entry, { ...payment, recordExpense: false });
    expect(getOccurrences([adjusted], "2026-02-01", "2026-02-28")).toHaveLength(1);
    expect(buildLoanSummary(adjusted, payment.date)?.remainingPrincipal).toBe(600_000);
  });
});
