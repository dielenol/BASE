import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerEntries, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup } from "@/modules/backups/service";
import { buildLoanSummary, getLoanMonthlyPayment, getOccurrences, type LedgerEntry } from "@/modules/ledger/domain";
import { buildLoanEntrySchedule, calculateLoanMonthlyAmount, getLoanScheduleEndDate } from "@/modules/ledger/loan-calculations";
import type { LoanPrepaymentInput } from "@/modules/ledger/loan-prepayments";
import { saveRecurringLink } from "@/modules/ledger/recurring-links";
import { addLoanPrepayment, createLedgerEntry, deleteLoanPrepayment, readLedgerState, updateLedgerEntry } from "@/modules/ledger/repository";

let ownerId: string;
let strangerId: string;
const createdUserIds = new Set<string>();
const today = "2026-10-20";

beforeEach(async () => {
  ownerId = randomUUID(); strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({ id, email: `loan-prepayments-${id}@life-os.test` })));
  createdUserIds.add(ownerId); createdUserIds.add(strangerId);
});

afterEach(async () => {
  try {
    if (createdUserIds.size) await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
    createdUserIds.clear();
  } finally { vi.unstubAllEnvs(); }
});

afterAll(async () => {
  try {
    if (createdUserIds.size) await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
  } finally { await getPool().end(); }
});

describe("loan prepayment persistence", () => {
  it("preserves a legacy prepayment's contractual cutoff and completed balance on a holiday", async () => {
    const input = loanInput();
    const loan = await createLedgerEntry(ownerId, { ...input, date: "2026-01-03", occurrenceDay: 3,
      loan: { ...input.loan!, paymentDay: 3 } });
    const original = buildLoanEntrySchedule(loan)!;
    const legacy = prepayment({ date: "2026-10-05", principalAmount: loan.loan!.principalAmount -
      original.slice(0, 10).reduce((sum, row) => sum + row.principalAmount, 0) });
    // JSON fixture from before the server-owned banking cutoff was introduced.
    await getDb().update(ledgerEntries).set({ loan: { ...loan.loan!, prepayments: [legacy] } })
      .where(eq(ledgerEntries.id, loan.id));
    await updateLedgerEntry(ownerId, loan.id, { title: "기존 완납 대출" });
    const saved = await readLoan(loan.id);
    expect(saved.loan?.prepayments).toEqual([legacy]);
    expect(buildLoanEntrySchedule(saved)!.slice(0, 10)).toEqual(original.slice(0, 10));
    expect(buildLoanSummary(saved, "2026-10-05")).toMatchObject({ paidMonths: 10, remainingPrincipal: 0 });
    expect(buildLoanSummary(saved, "2026-10-06")).toMatchObject({ paidMonths: 10, remainingPrincipal: 0 });
    await expect(updateLedgerEntry(ownerId, loan.id, { loan: { ...saved.loan!, paidPaymentCount: 9 } }))
      .rejects.toMatchObject({ code: "LOAN_PAYMENT_COUNT_MISMATCH" });
  });

  it.each([["2026-10-05", 9], ["2026-10-06", 10]] as const)("captures the adjusted cutoff on %s and protects it from later edits", async (date, cutoff) => {
    const input = loanInput();
    const loan = await createLedgerEntry(ownerId, { ...input, date: "2026-01-03", occurrenceDay: 3,
      loan: { ...input.loan!, paymentDay: 3 } });
    const payment = prepayment({ date, principalAmount: 20_000 });
    await addLoanPrepayment(ownerId, loan.id, { ...payment, appliedAfterPaymentCount: 12 } as LoanPrepaymentInput, today);
    let saved = await readLoan(loan.id);
    expect(saved.loan?.prepayments).toEqual([{ ...payment, appliedAfterPaymentCount: cutoff }]);
    await updateLedgerEntry(ownerId, loan.id, { loan: { ...saved.loan!,
      prepayments: [{ ...payment, appliedAfterPaymentCount: 12 }] } });
    saved = await readLoan(loan.id);
    expect(saved.loan?.prepayments).toEqual([{ ...payment, appliedAfterPaymentCount: cutoff }]);
    expect(getLoanMonthlyPayment(saved, "2026-10", today)!.totalAmount < getLoanMonthlyPayment(loan, "2026-10", today)!.totalAmount)
      .toBe(cutoff === 9);
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    expect((await readLoan(loan.id)).loan?.prepayments).toHaveLength(1);
  });

  it("persists partial principal independently of fees, lowers later payments and preserves maturity", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const payment = prepayment({ interestAmount: 4_000, feeAmount: 1_000 });
    const before = buildLoanSummary(loan, payment.date)!;
    const nextBefore = getLoanMonthlyPayment(loan, "2026-04", today)!;
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    const saved = await readLoan(loan.id);
    expect(saved.loan?.prepayments).toEqual([{ ...payment, appliedAfterPaymentCount: 3 }]);
    expect(saved).toMatchObject({ amount: loan.amount, date: loan.date, endDate: loan.endDate, loan: { totalPaymentMonths: 12 } });
    expect(getLoanScheduleEndDate(saved)).toBe("2026-12-15");
    expect(getLoanMonthlyPayment(saved, "2026-03", today)).toEqual(getLoanMonthlyPayment(loan, "2026-03", today));
    expect(getLoanMonthlyPayment(saved, "2026-04", today)!.totalAmount).toBeLessThan(nextBefore.totalAmount);
    expect(buildLoanSummary(saved, payment.date)!.remainingPrincipal).toBe(before.remainingPrincipal - payment.principalAmount);
    expect(getOccurrences([saved], payment.date, payment.date)).toEqual([expect.objectContaining({
      loanPrepaymentId: payment.id, amount: payment.principalAmount + payment.interestAmount + payment.feeAmount,
    })]);
    const future = getOccurrences([saved], "2026-04-01", "2026-12-31");
    expect(future).toHaveLength(9);
    expect(future.reduce((sum, row) => sum + row.amount, 0)).toBeLessThan(9 * loan.amount);
  });

  it("full payoff removes future scheduled outflows and latest cancellation restores them", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const payment = prepayment({ principalAmount: buildLoanSummary(loan, "2026-03-20")!.remainingPrincipal, feeAmount: 1_500 });
    const before = cashOutflows(loan, "2026-04-01", "2026-12-31");
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    const paid = await readLoan(loan.id);
    expect(buildLoanSummary(paid, payment.date)!.remainingPrincipal).toBe(0);
    expect(getOccurrences([paid], "2026-04-01", "2026-12-31")).toEqual([]);
    expect(getLoanMonthlyPayment(paid, "2026-04", today)).toBeNull();
    await deleteLoanPrepayment(ownerId, loan.id, payment.id);
    const restored = await readLoan(loan.id);
    expect(restored.loan?.prepayments).toEqual([]);
    expect(cashOutflows(restored, "2026-04-01", "2026-12-31")).toEqual(before);
    expect(getOccurrences([restored], payment.date, payment.date)).toEqual([]);
    expect(await deleteLoanPrepayment(ownerId, loan.id, payment.id)).toEqual(restored);
  });

  it("keeps a custom low monthly installment lower after saving and restores it on cancellation", async () => {
    const input = loanInput();
    const loan = await createLedgerEntry(ownerId, { ...input, amount: 20_000,
      loan: { ...input.loan!, annualInterestRate: 12, repaymentMethod: "equal-payment", monthlyPaymentAmount: 20_000 } });
    const payment = prepayment({ date: "2026-02-20", principalAmount: 100_000 });
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    const saved = await readLoan(loan.id);
    expect(getLoanMonthlyPayment(saved, "2026-03", today)?.totalAmount).toBe(18_311);
    expect(getLoanScheduleEndDate(saved)).toBe("2026-12-15");
    expect(buildLoanSummary(saved, "2026-12-31")?.remainingPrincipal).toBe(0);
    await deleteLoanPrepayment(ownerId, loan.id, payment.id);
    expect(getLoanMonthlyPayment(await readLoan(loan.id), "2026-03", today)?.totalAmount).toBe(20_000);
  });

  it("records balance-only prepayments without duplicating an existing withdrawal", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const payment = prepayment({ recordExpense: false });
    const before = buildLoanSummary(loan, payment.date)!.remainingPrincipal;
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    const saved = await readLoan(loan.id);
    expect(buildLoanSummary(saved, payment.date)!.remainingPrincipal).toBe(before - payment.principalAmount);
    expect(getOccurrences([saved], payment.date, payment.date)).toEqual([]);
  });

  it("rolls back overshoot and rejects writes to another owner's loan", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    await expect(addLoanPrepayment(ownerId, loan.id, prepayment({ principalAmount: 1_200_001 }), today))
      .rejects.toMatchObject({ status: 400, code: "PREPAYMENT_EXCEEDS_BALANCE" });
    expect(await readLoan(loan.id)).toEqual(loan);
    await expect(addLoanPrepayment(strangerId, loan.id, prepayment(), today)).rejects.toMatchObject({ status: 404 });
    await expect(deleteLoanPrepayment(strangerId, loan.id, randomUUID())).rejects.toMatchObject({ status: 404 });
    await expect(deleteLoanPrepayment(ownerId, "missing-loan", randomUUID())).rejects.toMatchObject({ status: 404 });
    expect(await readLoan(loan.id)).toEqual(loan);
  });

  it("accepts identical retries before date validation and rejects conflicting event IDs", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const payment = prepayment();
    const first = await addLoanPrepayment(ownerId, loan.id, payment, today);
    expect(await addLoanPrepayment(ownerId, loan.id, payment, "2026-03-01")).toEqual(first);
    await expect(addLoanPrepayment(ownerId, loan.id, { ...payment, principalAmount: payment.principalAmount + 1 }, today))
      .rejects.toMatchObject({ status: 409, code: "PREPAYMENT_ID_CONFLICT" });
    await expect(addLoanPrepayment(ownerId, loan.id, { ...payment, recordExpense: false }, today))
      .rejects.toMatchObject({ status: 409, code: "PREPAYMENT_ID_CONFLICT" });
    expect((await readLoan(loan.id)).loan?.prepayments).toEqual([{ ...payment, appliedAfterPaymentCount: 3 }]);
  });

  it("serializes concurrent appends and same-ID retries without losing or duplicating events", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const first = prepayment({ principalAmount: 50_000 });
    const second = prepayment({ principalAmount: 60_000 });
    await Promise.all([
      addLoanPrepayment(ownerId, loan.id, first, today),
      addLoanPrepayment(ownerId, loan.id, second, today),
      addLoanPrepayment(ownerId, loan.id, first, today),
    ]);
    const saved = await readLoan(loan.id);
    expect(saved.loan?.prepayments).toHaveLength(2);
    expect(saved.loan?.prepayments).toEqual(expect.arrayContaining([{ ...first, appliedAfterPaymentCount: 3 }, { ...second, appliedAfterPaymentCount: 3 }]));
    expect(buildLoanSummary(saved, first.date)!.remainingPrincipal)
      .toBe(buildLoanSummary(loan, first.date)!.remainingPrincipal - 110_000);
  });

  it("retains server events on stale ordinary edits and rejects rewritten financial terms", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const payment = prepayment();
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    await updateLedgerEntry(ownerId, loan.id, { title: "이름 변경", loan: { ...loan.loan! } });
    expect((await readLoan(loan.id)).loan?.prepayments).toEqual([{ ...payment, appliedAfterPaymentCount: 3 }]);
    for (const patch of [
      { loan: { ...loan.loan!, principalAmount: 2_000_000 } },
      { loan: null }, { endDate: "2026-11-15" }, { date: "2026-02-15" }, { amount: loan.amount + 1 },
    ]) {
      await expect(updateLedgerEntry(ownerId, loan.id, patch)).rejects.toMatchObject({ status: 400, code: "LOAN_HISTORY_LOCKED" });
    }
    expect((await readLoan(loan.id)).loan?.prepayments).toEqual([{ ...payment, appliedAfterPaymentCount: 3 }]);
  });

  it("only cancels the latest event, preserving earlier financial history", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const first = prepayment(); const second = prepayment({ date: "2026-04-20" });
    await addLoanPrepayment(ownerId, loan.id, first, today);
    const firstSchedule = cashOutflows(await readLoan(loan.id), "2026-05-01", "2026-12-31");
    await addLoanPrepayment(ownerId, loan.id, second, today);
    await expect(deleteLoanPrepayment(ownerId, loan.id, first.id)).rejects.toMatchObject({ status: 409, code: "PREPAYMENT_NOT_LATEST" });
    expect((await readLoan(loan.id)).loan?.prepayments).toEqual([{ ...first, appliedAfterPaymentCount: 3 }, { ...second, appliedAfterPaymentCount: 4 }]);
    await deleteLoanPrepayment(ownerId, loan.id, second.id);
    expect((await readLoan(loan.id)).loan?.prepayments).toEqual([{ ...first, appliedAfterPaymentCount: 3 }]);
    expect(cashOutflows(await readLoan(loan.id), "2026-05-01", "2026-12-31")).toEqual(firstSchedule);
  });

  it("clears links to future installments that a full payoff removes", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());
    const actual = await createLedgerEntry(ownerId, { ...loanInput(), id: randomUUID(), title: "대출 납입 출금", date: "2026-04-15",
      cadence: "variable", repeat: "none", occurrenceDay: null, endDate: null, loan: null });
    await saveRecurringLink(ownerId, { actualEntryId: actual.id, recurringEntryId: loan.id, occurrenceDate: "2026-04-15", decision: "matched" });
    expect((await readLoan(actual.id)).recurringEntryId).toBe(loan.id);
    await addLoanPrepayment(ownerId, loan.id, prepayment({ principalAmount: buildLoanSummary(loan, "2026-03-20")!.remainingPrincipal }), today);
    expect(await readLoan(actual.id)).toMatchObject({ recurringEntryId: null, recurringOccurrenceDate: null, recurringDecision: null });
  });

  it("preserves prepayment history, schedules and cash outflows through encrypted backup restore", async () => {
    vi.stubEnv("BACKUP_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    const loan = await createLedgerEntry(ownerId, loanInput()); const payment = prepayment();
    await addLoanPrepayment(ownerId, loan.id, payment, today);
    const before = await readLoan(loan.id);
    const ciphertext = encryptSecret(JSON.stringify(await buildBackupEnvelope(ownerId)), "BACKUP_ENCRYPTION_KEY");
    await deleteLoanPrepayment(ownerId, loan.id, payment.id);
    const preview = await previewBackupRestore(ownerId, ciphertext);
    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256, preview.currentRevision);
    const restored = await readLoan(loan.id);
    expect(restored.loan).toEqual(before.loan);
    expect(getOccurrences([restored], "2026-03-01", "2026-12-31")).toEqual(getOccurrences([before], "2026-03-01", "2026-12-31"));
  });
});

function prepayment(overrides: Partial<LoanPrepaymentInput> = {}): LoanPrepaymentInput {
  return { id: randomUUID(), date: "2026-03-20", principalAmount: 100_000, interestAmount: 0, feeAmount: 0, ...overrides };
}

function loanInput(): LedgerEntry {
  const loan = { loanKind: "amortized" as const, repaymentMethod: "equal-payment" as const, principalAmount: 1_200_000,
    annualInterestRate: 12, totalPaymentMonths: 12, monthlyPaymentAmount: 0, paymentDay: 15 };
  const amount = calculateLoanMonthlyAmount(loan)!;
  return { id: randomUUID(), title: "중도상환 검증 대출", amount, kind: "expense", cadence: "fixed", category: "대출",
    date: "2026-01-15", repeat: "monthly", occurrenceDay: 15, endDate: "2026-12-15", account: "생활비 계좌", settled: true,
    paymentMethod: "bank-account", aggregationStatus: "included", source: "manual", loan: { ...loan, monthlyPaymentAmount: amount } };
}

async function readLoan(id: string) {
  return (await readLedgerState(ownerId, { includeClassificationSuggestions: false })).entries.find((entry) => entry.id === id)!;
}

function cashOutflows(entry: LedgerEntry, start: string, end: string) {
  return getOccurrences([entry], start, end).map(({ date, amount }) => ({ date, amount }));
}
