import { describe, expect, it } from "vitest";

import { getLedgerReconciliation, getOccurrences, getRawOccurrenceByIdentity, type LedgerEntry } from "./domain";
import { buildLoanEntrySchedule, buildLoanSummary, getLoanMonthlyPayment, getLoanScheduleEndDate } from "./loan-calculations";
import { prepareLoanPrepayment, preserveLoanPrepayments } from "./loan-prepayments";
import { getRecurringOccurrenceDate, recurringOccurrenceKey } from "./recurring-reconciliation";
import { ledgerEntrySchema } from "./schemas";

const loan: LedgerEntry = {
  id: "loan", title: "대출", amount: 110_000, kind: "expense", cadence: "fixed", category: "대출",
  date: "2026-01-03", occurrenceDay: 3, repeat: "monthly", account: "은행", paymentMethod: "bank-account", settled: true,
  loan: { repaymentMethod: "equal-principal", principalAmount: 1_200_000, annualInterestRate: 12,
    totalPaymentMonths: 12, monthlyPaymentAmount: 110_000, paymentDay: 3 },
};
const prepayment = { id: "11111111-1111-4111-8111-111111111111", date: "2026-10-05",
  principalAmount: 50_000, interestAmount: 0, feeAmount: 0 };
const actual = (date: string, patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  ...loan, id: "actual", date, occurrenceDay: null, repeat: "none", loan: null, cadence: "variable", source: "kb-bank", ...patch,
});

describe("loan banking-day settlement", () => {
  it.each([
    ["2026-09", "2026-09-03", "2026-09-03"],
    ["2026-01", "2026-01-03", "2026-01-05"],
    ["2026-10", "2026-10-03", "2026-10-06"],
  ])("keeps the contractual identity and amount for %s", (month, contractualDate, dueDate) => {
    const payment = getLoanMonthlyPayment(loan, month, dueDate)!;
    expect(payment).toMatchObject({ monthKey: month, contractualDate, dueDate, isPaid: true });
    const occurrence = getOccurrences([loan], dueDate, dueDate)[0];
    expect(occurrence).toMatchObject({ contractualDate, occurrenceDate: dueDate, amount: payment.totalAmount });
    expect(getRecurringOccurrenceDate(occurrence)).toBe(contractualDate);
    expect(recurringOccurrenceKey(occurrence)).toBe(`loan:${contractualDate}`);
    expect(getRawOccurrenceByIdentity(loan, contractualDate)).toEqual(occurrence);
  });

  it("moves a final February installment into March and settles after contractual maturity", () => {
    const final = { ...loan, date: "2026-02-01", occurrenceDay: 31, endDate: "2026-02-28",
      loan: { ...loan.loan!, totalPaymentMonths: 1 } };
    expect(getLoanScheduleEndDate(final)).toBe("2026-02-28");
    expect(getOccurrences([final], "2026-02-01", "2026-02-28")).toEqual([]);
    expect(getOccurrences([final], "2026-03-01", "2026-03-03")).toMatchObject([
      { occurrenceDate: "2026-03-03", contractualDate: "2026-02-28", monthKey: "2026-03" },
    ]);
    expect(getOccurrences([final], "2026-02-01", "2026-04-30")).toHaveLength(1);
    expect(buildLoanSummary(final, "2026-03-02")?.paidMonths).toBe(0);
    expect(buildLoanSummary(final, "2026-03-03")?.paidMonths).toBe(1);
    expect(getLoanMonthlyPayment(final, "2026-02", "2026-03-03")).toMatchObject({ isPaid: true });
  });

  it("uses the scheduled calendar for temporary holidays while retaining actual withdrawals", () => {
    const temporaryHoliday = { ...loan, date: "2025-01-01", occurrenceDay: 27, endDate: "2025-01-27",
      loan: { ...loan.loan!, totalPaymentMonths: 1, paymentDay: 27 } };
    expect(getLoanMonthlyPayment(temporaryHoliday, "2025-01", "2025-01-27"))
      .toMatchObject({ contractualDate: "2025-01-27", dueDate: "2025-01-27", isPaid: true });
    expect(getLoanMonthlyPayment(temporaryHoliday, "2025-01", "2025-01-31", { date: "2025-01-31", amount: 107_000 }))
      .toMatchObject({ dueDate: "2025-01-27", actualDate: "2025-01-31", totalAmount: 107_000, isPaid: true, paymentBasis: "transaction" });
  });

  it("waits through holidays while preserving manual and confirmed payment precedence", () => {
    expect(buildLoanSummary(loan, "2026-10-05")?.paidMonths).toBe(9);
    expect(buildLoanSummary(loan, "2026-10-06")?.paidMonths).toBe(10);
    expect(getLoanMonthlyPayment({ ...loan, loan: { ...loan.loan!, paidPaymentCount: 10 } }, "2026-10", "2026-10-02"))
      .toMatchObject({ isPaid: true, paymentBasis: "manual" });
    expect(getLoanMonthlyPayment(loan, "2026-10", "2026-10-03", { date: "2026-10-03", amount: 107_000 }))
      .toMatchObject({ dueDate: "2026-10-06", actualDate: "2026-10-03", totalAmount: 107_000, isPaid: true, paymentBasis: "transaction" });
  });
});

describe("loan recurring identity compatibility", () => {
  const amount = getLoanMonthlyPayment(loan, "2026-10", "2026-10-06")!.totalAmount;
  it.each(["2026-10-03", "2026-10-06"])("counts a unique exact withdrawal on %s once", (date) => {
    const result = getLedgerReconciliation([loan, actual(date, { amount })], "2026-10-01", "2026-10-08");
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].automatic).toBe(true);
    expect(result.occurrences).toMatchObject([{ id: "actual", occurrenceDate: date,
      contractualDate: "2026-10-03", scheduledDate: "2026-10-06" }]);
    expect(result.occurrences).toHaveLength(1);
  });

  it("retains manual matched and separate links outside the new effective window", () => {
    for (const recurringDecision of ["matched", "separate"] as const) {
      const paid = actual("2026-09-26", { recurringDecision, recurringEntryId: loan.id,
        recurringOccurrenceDate: "2026-10-03", amount });
      const result = getLedgerReconciliation([loan, paid], "2026-10-06", "2026-10-06");
      expect(result[recurringDecision === "matched" ? "matches" : "separated"]).toHaveLength(1);
      expect(result.occurrences).toHaveLength(recurringDecision === "matched" ? 0 : 1);
      expect(getLedgerReconciliation([loan, paid], paid.date, paid.date)
        [recurringDecision === "matched" ? "matches" : "separated"]).toHaveLength(1);
    }
    const fresh = getLedgerReconciliation([loan, actual("2026-09-26", { amount })], "2026-10-06", "2026-10-06");
    expect(fresh.matches).toEqual([]);
    expect(fresh.reviews).toEqual([]);
  });

  it("continues skipping the saved contractual installment", () => {
    const skipped = { ...loan, skippedOccurrenceDates: ["2026-10-03"] };
    expect(getOccurrences([skipped], "2026-10-01", "2026-10-08")).toEqual([]);
    expect(getRawOccurrenceByIdentity(skipped, "2026-10-03")).toBeUndefined();
  });
});

describe("prepayment banking-day cutoff history", () => {
  it("allows a final installment's shifted settlement date without reopening later dates", () => {
    const final = { ...loan, date: "2026-02-01", occurrenceDay: 31, endDate: "2026-02-28",
      loan: { ...loan.loan!, totalPaymentMonths: 1 } };
    const before = prepareLoanPrepayment(final, { ...prepayment, date: "2026-03-02" }, "2026-03-03");
    expect(before.appliedAfterPaymentCount).toBe(0);
    const adjusted = { ...final, loan: { ...final.loan, prepayments: [before] } };
    expect(getLoanMonthlyPayment(adjusted, "2026-02", "2026-03-03")!.totalAmount)
      .toBeLessThan(getLoanMonthlyPayment(final, "2026-02", "2026-03-03")!.totalAmount);
    expect(() => prepareLoanPrepayment(final, { ...prepayment, date: "2026-03-03" }, "2026-03-03"))
      .toThrow("초과"); // The regular final installment has already settled all principal.
    expect(() => prepareLoanPrepayment(final, { ...prepayment, date: "2026-03-04" }, "2026-03-04"))
      .toThrow("마지막 납입일");
    // An explicitly ended series can retain principal after its last eligible installment.
    const ended = { ...final, loan: { ...final.loan, totalPaymentMonths: 12 } };
    expect(prepareLoanPrepayment(ended, { ...prepayment, date: "2026-03-03" }, "2026-03-03").appliedAfterPaymentCount).toBe(1);
    expect(() => prepareLoanPrepayment({ ...final, endDate: "2026-02-27" },
      { ...prepayment, date: "2026-03-02" }, "2026-03-03")).toThrow("마지막 납입일");
  });

  it("applies a new prepayment before a rolled installment and after one on the banking day", () => {
    const original = buildLoanEntrySchedule(loan)!;
    for (const [date, cutoff] of [["2026-10-05", 9], ["2026-10-06", 10]] as const) {
      const saved = prepareLoanPrepayment(loan, { ...prepayment, date }, date);
      expect(saved.appliedAfterPaymentCount).toBe(cutoff);
      const adjusted = buildLoanEntrySchedule({ ...loan, loan: { ...loan.loan!, prepayments: [saved] } })!;
      expect(adjusted.slice(0, cutoff)).toEqual(original.slice(0, cutoff));
      expect(adjusted[cutoff].totalAmount).toBeLessThan(original[cutoff].totalAmount);
      expect(adjusted.reduce((sum, row) => sum + row.principalAmount, saved.principalAmount)).toBe(1_200_000);
    }
  });

  it("preserves an existing contractual cutoff and full-payoff balance through the holiday", () => {
    const legacy = { ...prepayment, principalAmount: 200_000 };
    const entry = { ...loan, loan: { ...loan.loan!, prepayments: [legacy] } };
    const original = buildLoanEntrySchedule(loan)!;
    expect(buildLoanEntrySchedule(entry)!.slice(0, 10)).toEqual(original.slice(0, 10));
    expect(buildLoanSummary(entry, "2026-10-05")).toMatchObject({ paidMonths: 10, remainingPrincipal: 0 });
    expect(buildLoanSummary(entry, "2026-10-06")).toMatchObject({ paidMonths: 10, remainingPrincipal: 0 });
    expect(buildLoanSummary(entry, "2026-10-04")?.remainingPrincipal).toBe(300_000);
    expect(() => preserveLoanPrepayments({ loan: { ...entry.loan, paidPaymentCount: 9 } }, entry)).toThrow("작게");
  });

  it("keeps trusted cutoffs on ordinary edits and round trips while ignoring injected command cutoffs", () => {
    const saved = prepareLoanPrepayment(loan, { ...prepayment, appliedAfterPaymentCount: 12 } as typeof prepayment, prepayment.date);
    expect(saved.appliedAfterPaymentCount).toBe(9);
    const entry = { ...loan, loan: { ...loan.loan!, prepayments: [saved] } };
    expect(ledgerEntrySchema.parse(entry).loan?.prepayments).toEqual([saved]);
    expect(preserveLoanPrepayments({ loan: { ...entry.loan, prepayments: [{ ...saved, appliedAfterPaymentCount: 12 }] } }, entry)
      .loan?.prepayments).toEqual([saved]);
    const next = prepareLoanPrepayment({ ...entry, loan: { ...entry.loan, prepayments: [{ ...saved, appliedAfterPaymentCount: undefined }] } },
      { ...prepayment, id: "22222222-2222-4222-8222-222222222222", principalAmount: 20_000 }, prepayment.date);
    expect(next.appliedAfterPaymentCount).toBe(10);
  });
});
