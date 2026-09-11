import { describe, expect, it } from "vitest";

import type { LedgerEntry } from "./domain";
import {
  buildLoanSummary,
  getLoanMonthlyPayment,
  getLoanPaymentDay,
  getLoanScheduleEndDate,
  getLoanScheduleStartDate,
} from "./loan-calculations";

const loanEntry: LedgerEntry = {
  id: "loan",
  title: "대출 상환",
  amount: 110_000,
  kind: "expense",
  cadence: "fixed",
  category: "대출",
  date: "2026-01-15",
  repeat: "monthly",
  account: "은행",
  settled: true,
  loan: {
    principalAmount: 1_200_000,
    annualInterestRate: 5,
    totalPaymentMonths: 12,
    monthlyPaymentAmount: 110_000,
    paymentDay: 15,
  },
};

describe("loan payment schedule", () => {
  it("starts next month when this month's payment day precedes the entry date", () => {
    const entry = { ...loanEntry, date: "2026-01-20" };

    expect(getLoanScheduleStartDate(entry)).toBe("2026-02-15");
    expect(getLoanScheduleEndDate(entry)).toBe("2027-01-15");
    expect(getLoanMonthlyPayment(entry, "2026-01", "2026-01-31")).toBeNull();
    expect(getLoanMonthlyPayment(entry, "2026-02", "2026-02-14")).toMatchObject({
      dueDate: "2026-02-15",
      installmentNumber: 1,
    });
    expect(getLoanMonthlyPayment(entry, "2027-01", "2027-01-15")).toMatchObject({
      installmentNumber: 12,
    });
    expect(getLoanMonthlyPayment(entry, "2027-02", "2027-02-15")).toBeNull();
    expect(buildLoanSummary(entry, "2026-02-14")).toMatchObject({ paidMonths: 0 });
    expect(buildLoanSummary(entry, "2026-02-15")).toMatchObject({ paidMonths: 1 });
  });

  it("uses the configured payment date for the first installment", () => {
    const entry = { ...loanEntry, date: "2026-01-10" };

    expect(getLoanScheduleStartDate(entry)).toBe("2026-01-15");
    expect(getLoanMonthlyPayment(entry, "2026-01", "2026-01-10")).toMatchObject({
      dueDate: "2026-01-15",
      installmentNumber: 1,
    });
    expect(buildLoanSummary(entry, "2026-01-14")).toMatchObject({ paidMonths: 0 });
  });

  it("uses occurrenceDay before the loan metadata and falls back to the entry day", () => {
    const entry = { ...loanEntry, occurrenceDay: 25 };

    expect(getLoanPaymentDay(entry)).toBe(25);
    expect(getLoanScheduleStartDate(entry)).toBe("2026-01-25");
    expect(getLoanScheduleEndDate(entry)).toBe("2026-12-25");
    expect(getLoanMonthlyPayment(entry, "2026-02", "2026-02-15")).toMatchObject({
      dueDate: "2026-02-25",
    });
    expect(getLoanPaymentDay({ ...loanEntry, loan: { ...loanEntry.loan!, paymentDay: undefined } }))
      .toBe(15);
  });

  it("crosses a year boundary when occurrenceDay precedes the initial date", () => {
    const entry = { ...loanEntry, date: "2026-12-25", occurrenceDay: 10 };

    expect(getLoanScheduleStartDate(entry)).toBe("2027-01-10");
    expect(getLoanScheduleEndDate(entry)).toBe("2027-12-10");
  });

  it("clamps short months without moving subsequent payments away from month end", () => {
    const entry = {
      ...loanEntry,
      date: "2026-02-15",
      occurrenceDay: 31,
      loan: { ...loanEntry.loan!, totalPaymentMonths: 2 },
    };

    expect(getLoanScheduleStartDate(entry)).toBe("2026-02-28");
    expect(getLoanScheduleEndDate(entry)).toBe("2026-03-31");
    expect(getLoanMonthlyPayment(entry, "2026-02", "2026-02-28")).toMatchObject({
      dueDate: "2026-02-28",
      installmentNumber: 1,
    });
    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-31")).toMatchObject({
      dueDate: "2026-03-31",
      installmentNumber: 2,
    });
    expect(buildLoanSummary(entry, "2026-03-30")).toMatchObject({ paidMonths: 1 });
    expect(buildLoanSummary(entry, "2026-03-31")).toMatchObject({ paidMonths: 2 });
  });

  it("includes a first occurrence on the clamped start date and handles leap years", () => {
    const entry = { ...loanEntry, date: "2028-02-29", occurrenceDay: 31 };

    expect(getLoanScheduleStartDate(entry)).toBe("2028-02-29");
    expect(getLoanMonthlyPayment(entry, "2028-02", "2028-02-29")).toMatchObject({
      dueDate: "2028-02-29",
      installmentNumber: 1,
    });
    expect(getLoanMonthlyPayment(entry, "2028-03", "2028-03-31")).toMatchObject({
      dueDate: "2028-03-31",
    });
  });

  it("stops payments and date-based estimates at an explicit end date", () => {
    const entry = { ...loanEntry, endDate: "2026-02-14" };

    expect(getLoanMonthlyPayment(entry, "2026-02", "2026-03-31")).toBeNull();
    expect(buildLoanSummary(entry, "2026-03-31")).toMatchObject({
      paidMonths: 1,
      paidPrincipal: 100_000,
      isEstimated: true,
    });
    expect(buildLoanSummary({ ...entry, endDate: "2026-01-14" }, "2026-03-31"))
      .toMatchObject({ paidMonths: 0 });
  });

  it("does not give non-loans a loan schedule", () => {
    const entry = { ...loanEntry, loan: undefined };

    expect(getLoanMonthlyPayment(entry, "2026-01", "2026-01-31")).toBeNull();
    expect(buildLoanSummary(entry, "2026-01-31")).toBeNull();
    expect(getLoanScheduleEndDate(entry)).toBeNull();
  });
});

describe("loan settlement evidence", () => {
  it("keeps past payments unconfirmed and labels date-based progress as estimated", () => {
    expect(getLoanMonthlyPayment(loanEntry, "2026-03", "2026-09-11")).toMatchObject({
      isPaid: false,
      actualDate: null,
    });
    expect(buildLoanSummary(loanEntry, "2026-03-14")).toMatchObject({
      paidMonths: 2,
      paidPrincipal: 200_000,
      remainingPrincipal: 1_000_000,
      isEstimated: true,
    });
  });

  it("uses an explicit paid count for both progress and the individual installment", () => {
    const entry = { ...loanEntry, loan: { ...loanEntry.loan!, paidPaymentCount: 2 } };

    expect(getLoanMonthlyPayment(entry, "2026-02", "2026-09-11")).toMatchObject({ isPaid: true });
    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-09-11")).toMatchObject({ isPaid: false });
    expect(buildLoanSummary(entry, "2026-09-11")).toMatchObject({
      paidMonths: 2,
      paidPrincipal: 200_000,
      isEstimated: false,
    });
  });

  it.each([
    [0, 0],
    [-3, 0],
    [2.9, 2],
    [99, 12],
  ])("clamps an explicit paid count of %s to %s", (paidPaymentCount, expected) => {
    const entry = { ...loanEntry, loan: { ...loanEntry.loan!, paidPaymentCount } };

    expect(buildLoanSummary(entry, "2026-09-11")).toMatchObject({
      paidMonths: expected,
      isEstimated: false,
    });
  });

  it("reflects the actual date and amount of a confirmed withdrawal", () => {
    expect(getLoanMonthlyPayment(loanEntry, "2026-03", "2026-03-17", {
      date: "2026-03-17",
      amount: 109_000,
    })).toMatchObject({
      dueDate: "2026-03-15",
      actualDate: "2026-03-17",
      principalAmount: 100_000,
      interestAmount: 9_000,
      totalAmount: 109_000,
      isPaid: true,
    });
  });

  it("accepts a linked withdrawal after the schedule month without changing its installment", () => {
    expect(getLoanMonthlyPayment(loanEntry, "2026-03", "2026-04-01", {
      date: "2026-04-01",
      amount: 111_000,
    })).toMatchObject({
      monthKey: "2026-03",
      actualDate: "2026-04-01",
      installmentNumber: 3,
      totalAmount: 111_000,
      isPaid: true,
    });
  });

  it("does not mark a future actual withdrawal paid even when the paid count includes it", () => {
    const entry = { ...loanEntry, loan: { ...loanEntry.loan!, paidPaymentCount: 12 } };

    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-16", {
      date: "2026-03-17",
      amount: 109_000,
    })).toMatchObject({ actualDate: "2026-03-17", isPaid: false });
  });
});

describe("loan amount consistency", () => {
  it("uses an edited ledger amount instead of stale loan payment metadata", () => {
    const entry = { ...loanEntry, amount: 105_000 };

    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-17")).toMatchObject({
      principalAmount: 100_000,
      interestAmount: 5_000,
      totalAmount: 105_000,
    });
    expect(buildLoanSummary(entry, "2026-03-14")).toMatchObject({
      interestIncludedRemainingBalance: 1_050_000,
      remainingInterestAmount: 50_000,
    });
  });

  it("caps principal at the payment amount when the edited amount cannot cover the estimate", () => {
    const entry = { ...loanEntry, amount: 90_000 };

    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-17")).toMatchObject({
      principalAmount: 90_000,
      interestAmount: 0,
      totalAmount: 90_000,
    });
    expect(buildLoanSummary(entry, "2026-03-14")).toMatchObject({
      paidPrincipal: 180_000,
      remainingPrincipal: 1_020_000,
      interestIncludedRemainingBalance: 900_000,
      remainingInterestAmount: 0,
    });
    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-17", {
      date: "2026-03-17",
      amount: 80_000,
    })).toMatchObject({ principalAmount: 80_000, totalAmount: 80_000, interestAmount: 0 });
  });

  it("preserves principal rounding across installments", () => {
    const entry = {
      ...loanEntry,
      amount: 35,
      loan: { ...loanEntry.loan!, principalAmount: 100, totalPaymentMonths: 3 },
    };
    const payments = ["2026-01", "2026-02", "2026-03"].map((monthKey) =>
      getLoanMonthlyPayment(entry, monthKey, "2026-03-31")!,
    );

    expect(payments.map((payment) => payment.principalAmount)).toEqual([33, 33, 34]);
    expect(payments.reduce((total, payment) => total + payment.principalAmount, 0)).toBe(100);
    expect(buildLoanSummary(entry, "2026-03-31")).toMatchObject({
      paidPrincipal: 100,
      remainingPrincipal: 0,
    });
  });

  it("uses ledger amounts for credit-line interest and explicit principal progress", () => {
    const entry: LedgerEntry = {
      ...loanEntry,
      amount: 6_000,
      loan: {
        loanKind: "credit-line",
        principalAmount: 1_000_000,
        paidPrincipalAmount: 250_000,
        annualInterestRate: 5,
        monthlyPaymentAmount: 5_000,
      },
    };

    expect(getLoanScheduleEndDate(entry)).toBeNull();
    expect(getLoanMonthlyPayment(entry, "2026-03", "2026-03-31")).toMatchObject({
      installmentNumber: null,
      principalAmount: 0,
      interestAmount: 6_000,
      totalAmount: 6_000,
      isPaid: false,
    });
    expect(buildLoanSummary(entry, "2026-03-31")).toMatchObject({
      paidMonths: null,
      paidPrincipal: 250_000,
      remainingPrincipal: 750_000,
      repaymentRate: 0.25,
      isEstimated: false,
    });
  });
});
