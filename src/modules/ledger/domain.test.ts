import { describe, expect, it } from "vitest";

import {
  buildLedgerAnalytics,
  buildLoanSummary,
  EMPTY_LEDGER_STATE,
  getAccountingMonthKey,
  getOccurrences,
  type LedgerEntry,
} from "@/modules/ledger/domain";

const expense: LedgerEntry = {
  id: "expense",
  title: "고정 지출",
  amount: 100_000,
  kind: "expense",
  cadence: "fixed",
  category: "공용 고정지출",
  date: "2026-01-31",
  repeat: "monthly",
  occurrenceDay: 31,
  account: "계좌",
  settled: false,
  aggregationStatus: "included",
};

describe("ledger domain", () => {
  it("rolls the accounting month on the 14th", () => {
    expect(getAccountingMonthKey("2026-07-13")).toBe("2026-07");
    expect(getAccountingMonthKey("2026-07-14")).toBe("2026-08");
  });

  it("clamps monthly occurrences to the last day", () => {
    expect(getOccurrences([expense], "2026-02-01", "2026-02-28")[0].occurrenceDate).toBe(
      "2026-02-28",
    );
  });

  it("expands one-off and bounded daily entries", () => {
    const once = { ...expense, id: "once", repeat: "none" as const, date: "2026-02-10" };
    const daily = {
      ...expense,
      id: "daily",
      repeat: "daily" as const,
      date: "2026-02-10",
      endDate: "2026-02-12",
    };
    expect(getOccurrences([once], "2026-02-01", "2026-02-28")).toHaveLength(1);
    expect(getOccurrences([daily], "2026-02-01", "2026-02-28")).toHaveLength(3);
  });

  it("excludes review and excluded entries from analytics", () => {
    const analytics = buildLedgerAnalytics(
      {
        ...EMPTY_LEDGER_STATE,
        entries: [expense, { ...expense, id: "excluded", aggregationStatus: "excluded" }],
      },
      "2026-03",
    );
    expect(analytics.monthlyExpense).toBe(100_000);
  });

  it("matches the legacy amortized-loan progress rule", () => {
    const summary = buildLoanSummary(
      {
        ...expense,
        id: "loan",
        date: "2026-01-15",
        category: "대출",
        amount: 110_000,
        loan: {
          principalAmount: 1_200_000,
          annualInterestRate: 5,
          totalPaymentMonths: 12,
          monthlyPaymentAmount: 110_000,
          paymentDay: 15,
        },
      },
      "2026-03-14",
    );
    expect(summary).toMatchObject({ paidMonths: 2, paidPrincipal: 200_000, remainingPrincipal: 1_000_000 });
  });

  it("uses explicitly paid principal for a credit line", () => {
    const summary = buildLoanSummary(
      {
        ...expense,
        loan: {
          loanKind: "credit-line",
          principalAmount: 1_000_000,
          paidPrincipalAmount: 250_000,
          annualInterestRate: 5,
          monthlyPaymentAmount: 0,
        },
      },
      "2026-03-14",
    );
    expect(summary).toMatchObject({ paidMonths: null, remainingPrincipal: 750_000, repaymentRate: 0.25 });
  });
});
