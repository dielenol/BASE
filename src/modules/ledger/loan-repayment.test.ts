import { describe, expect, it } from "vitest";

import { buildCashflowProjection } from "./cashflow";
import { EMPTY_LEDGER_STATE, getOccurrences, type LedgerEntry, type LoanDetails } from "./domain";
import { normalizeLoanEntryInput } from "./entry-consistency";
import { buildLoanRepaymentSchedule, buildLoanSummary, calculateLoanMonthlyAmount, getLoanMonthlyPayment } from "./loan-calculations";
import { ledgerEntryPatchSchema, ledgerEntrySchema } from "./schemas";

const loan: LoanDetails = {
  loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 1_200_000,
  annualInterestRate: 12, totalPaymentMonths: 12, monthlyPaymentAmount: 112_000, paymentDay: 15,
};
const entry: LedgerEntry = {
  id: "loan", title: "대출", date: "2026-01-15", occurrenceDay: 15, amount: 112_000,
  kind: "expense", cadence: "fixed", category: "대출", repeat: "monthly", account: "은행",
  paymentMethod: "bank-account", settled: true, loan,
};

describe("loan repayment methods", () => {
  it("reduces equal-principal interest and sums the remaining installments", () => {
    const schedule = buildLoanRepaymentSchedule(loan)!;
    expect(calculateLoanMonthlyAmount(loan)).toBe(112_000);
    expect(schedule.map((payment) => payment.totalAmount)).toEqual([
      112_000, 111_000, 110_000, 109_000, 108_000, 107_000, 106_000, 105_000, 104_000, 103_000, 102_000, 101_000,
    ]);
    expect(buildLoanSummary(entry, "2026-02-19")).toMatchObject({
      paidMonths: 2, paidPrincipal: 200_000, remainingPrincipal: 1_000_000,
      remainingInterestAmount: 55_000, interestIncludedRemainingBalance: 1_055_000,
    });
    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-01"))
      .toMatchObject({ totalAmount: 110_000, principalAmount: 100_000, interestAmount: 10_000 });
  });

  it("amortizes equal payments with decreasing interest and increasing principal", () => {
    const terms = { ...loan, repaymentMethod: "equal-payment" as const };
    const amount = calculateLoanMonthlyAmount(terms)!;
    expect(amount).toBe(106_619);
    const schedule = buildLoanRepaymentSchedule(terms, amount)!;
    expect(schedule[0]).toEqual({ totalAmount: 106_619, principalAmount: 94_619, interestAmount: 12_000 });
    expect(schedule[1]).toEqual({ totalAmount: 106_619, principalAmount: 95_565, interestAmount: 11_054 });
    expect(schedule.slice(0, -1).every((payment) => payment.totalAmount === amount)).toBe(true);
    expect(schedule.reduce((sum, payment) => sum + payment.principalAmount, 0)).toBe(1_200_000);
    expect(Math.abs(schedule.at(-1)!.totalAmount - amount)).toBeLessThan(12);
    const fixed = { ...entry, amount, loan: { ...terms, monthlyPaymentAmount: amount } };
    expect(buildLoanSummary(fixed, "2026-02-19")).toMatchObject({ paidPrincipal: 190_184, remainingPrincipal: 1_009_816 });
    expect(buildLoanSummary(fixed, "2026-12-31")).toMatchObject({ remainingPrincipal: 0, remainingInterestAmount: 0 });
  });

  it.each(["equal-principal", "equal-payment"] as const)("settles whole-won and zero-interest residue for %s", (repaymentMethod) => {
    const terms = { ...loan, principalAmount: 100, annualInterestRate: 0, totalPaymentMonths: 3, repaymentMethod };
    const schedule = buildLoanRepaymentSchedule(terms, calculateLoanMonthlyAmount(terms)!)!;
    expect(schedule.map((payment) => payment.totalAmount)).toEqual([33, 33, 34]);
    expect(schedule.every((payment) => payment.interestAmount === 0)).toBe(true);
    expect(buildLoanRepaymentSchedule({ ...terms, totalPaymentMonths: 1 })![0].totalAmount).toBe(100);
    expect(calculateLoanMonthlyAmount({ ...terms, annualInterestRate: 0.00000001 })).toBe(33);
  });

  it("keeps a manually entered equal payment and settles the remaining balance at maturity", () => {
    const manual = { ...entry, amount: 107_000, loan: { ...loan, repaymentMethod: "equal-payment" as const, monthlyPaymentAmount: 107_000 } };
    expect(normalizeLoanEntryInput(manual).amount).toBe(107_000);
    const schedule = buildLoanRepaymentSchedule(manual.loan)!;
    expect(schedule[0]).toEqual({ totalAmount: 107_000, principalAmount: 95_000, interestAmount: 12_000 });
    expect(schedule.at(-1)!.totalAmount).toBeLessThan(107_000);
    expect(schedule.reduce((sum, payment) => sum + payment.principalAmount, 0)).toBe(1_200_000);
    expect(getLoanMonthlyPayment(manual, "2026-02", "2026-02-16", { amount: 106_999, date: "2026-02-16" }))
      .toMatchObject({ totalAmount: 106_999, isPaid: true });
  });

  it("settles every won even when the final cumulative division rounds down", () => {
    const terms = { ...loan, principalAmount: 1, annualInterestRate: 0, totalPaymentMonths: 49 };
    const schedule = buildLoanRepaymentSchedule(terms)!;
    expect(schedule.reduce((sum, payment) => sum + payment.principalAmount, 0)).toBe(1);
    expect(schedule.at(-1)).toEqual({ principalAmount: 1, interestAmount: 0, totalAmount: 1 });
  });

  it("reflects monthly amounts in occurrences, cash flow, and confirmed withdrawals exactly once", () => {
    expect(getOccurrences([entry], "2026-01-01", "2026-03-31").map((item) => item.amount))
      .toEqual([110_000, 111_000, 112_000]);
    const actual: LedgerEntry = {
      ...entry, id: "actual", title: "실제 출금", loan: null, repeat: "none", cadence: "variable",
      date: "2026-02-16", amount: 111_001, recurringDecision: "matched",
      recurringEntryId: entry.id, recurringOccurrenceDate: "2026-02-15",
    };
    const result = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, entries: [entry, actual], cashReserve: 1_000_000 }, items: [],
      startDate: "2026-01-01", endDate: "2026-03-31",
    });
    expect(result.rows.map((row) => row.amount)).toEqual([112_000, 111_001, 110_000]);
    expect(result.summary).toMatchObject({ cashExpense: 333_001, finalCashBalance: 666_999 });
    expect(getOccurrences([entry], "2027-01-01", "2027-02-28")).toEqual([]);
  });

  it("uses the clamped first due date for the installment amount and honors an early end", () => {
    const delayed = { ...entry, date: "2026-01-20", endDate: "2026-04-14" };
    expect(getOccurrences([delayed], "2026-01-01", "2026-05-31").map((item) => [item.occurrenceDate, item.amount]))
      .toEqual([["2026-03-16", 111_000], ["2026-02-19", 112_000]]);
    const monthEnd = { ...entry, date: "2028-02-29", occurrenceDay: 31 };
    expect(getOccurrences([monthEnd], "2028-02-01", "2028-03-31").map((item) => [item.occurrenceDate, item.amount]))
      .toEqual([["2028-03-31", 111_000], ["2028-02-29", 112_000]]);
  });

  it("normalizes automatic payments on the server and rejects incompatible or unsafe terms", () => {
    expect(normalizeLoanEntryInput({ ...entry, amount: 1, loan: { ...loan, monthlyPaymentAmount: 999 } }))
      .toMatchObject({ amount: 112_000, loan: { monthlyPaymentAmount: 112_000 } });
    expect(normalizeLoanEntryInput({ loan: { ...loan, annualInterestRate: 6 } }, entry))
      .toMatchObject({ amount: 106_000, loan: { monthlyPaymentAmount: 106_000 } });
    expect(() => normalizeLoanEntryInput({ amount: 100_000 }, entry)).toThrow("원금균등상환 금액은 자동 계산");
    for (const overrides of [
      { loanKind: "credit-line" as const }, { totalPaymentMonths: 0 }, { totalPaymentMonths: 1_201 },
      { annualInterestRate: Infinity }, { annualInterestRate: -1 },
    ]) expect(() => normalizeLoanEntryInput({ ...entry, loan: { ...loan, ...overrides } })).toThrow();
    expect(() => normalizeLoanEntryInput({ ...entry, amount: 12_000, loan: { ...loan, repaymentMethod: "equal-payment", monthlyPaymentAmount: 12_000 } })).toThrow("첫 회차 이자보다 크게");
    expect(ledgerEntrySchema.parse(entry).loan?.repaymentMethod).toBe("equal-principal");
    expect(ledgerEntryPatchSchema.parse({ loan }).loan?.repaymentMethod).toBe("equal-principal");
    expect(ledgerEntrySchema.safeParse({ ...entry, loan: { ...loan, repaymentMethod: "unknown" } }).success).toBe(false);
  });

  it("preserves the saved fixed amounts of legacy and credit-line loans", () => {
    for (const loanKind of ["amortized", "credit-line"] as const) {
      const legacy = { ...entry, loan: { ...loan, loanKind, repaymentMethod: undefined } };
      expect(buildLoanRepaymentSchedule(legacy.loan)).toBeNull();
      expect(getOccurrences([legacy], "2026-01-01", "2026-03-31").map((item) => item.amount))
        .toEqual([112_000, 112_000, 112_000]);
    }
  });

  it.each([{ annualInterestRate: 101 }, { totalPaymentMonths: 1_201 }])("only bounds calculated schedules, preserving legacy terms: %j", (terms) => {
    const legacy = { ...loan, ...terms, repaymentMethod: undefined };
    expect(ledgerEntryPatchSchema.parse({ loan: legacy }).loan).toEqual(legacy);
    expect(ledgerEntrySchema.parse({ ...entry, loan: legacy }).loan).toEqual(legacy);
    for (const repaymentMethod of ["equal-principal", "equal-payment"] as const) {
      expect(ledgerEntryPatchSchema.safeParse({ loan: { ...legacy, repaymentMethod } }).success).toBe(false);
    }
  });
});
