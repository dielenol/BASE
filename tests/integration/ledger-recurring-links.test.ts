import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerEntries, users } from "@/db/schema";
import { encryptSecret } from "@/lib/crypto";
import {
  buildBackupEnvelope,
  previewBackupRestore,
  restoreEncryptedBackup,
} from "@/modules/backups/service";
import {
  getEntryRecurrenceEndDate,
  getLedgerReconciliation,
  getLoanMonthlyPayment,
  getOccurrences,
  type LedgerEntry,
} from "@/modules/ledger/domain";
import { buildLedgerImportIdentity } from "@/modules/ledger/import-identity";
import type { LedgerImportBatch } from "@/modules/ledger/imports";
import { saveRecurringLink } from "@/modules/ledger/recurring-links";
import { ledgerEntryPatchSchema } from "@/modules/ledger/schemas";
import {
  commitLedgerImport,
  createLedgerEntry,
  deleteLedgerEntry,
  previewLedgerImport,
  readLedgerState,
  scanLedgerDuplicateCandidates,
  updateLedgerEntriesBulk,
  updateLedgerEntry,
} from "@/modules/ledger/repository";

let ownerId: string;
let strangerId: string;
const createdUserIds = new Set<string>();

beforeEach(async () => {
  ownerId = randomUUID();
  strangerId = randomUUID();
  await getDb().insert(users).values([ownerId, strangerId].map((id) => ({
    id,
    email: `ledger-recurring-${id}@life-os.test`,
  })));
  createdUserIds.add(ownerId);
  createdUserIds.add(strangerId);
});

afterEach(async () => {
  try {
    if (createdUserIds.size > 0) {
      await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
      createdUserIds.clear();
    }
  } finally {
    vi.unstubAllEnvs();
  }
});

afterAll(async () => {
  try {
    if (createdUserIds.size > 0) {
      await getDb().delete(users).where(inArray(users.id, [...createdUserIds]));
    }
  } finally {
    await getPool().end();
  }
});

describe("recurring ledger link persistence", () => {
  it("counts one later installment at the actual amount and date after a fresh read", async () => {
    const { scheduled, actual } = await createPair();
    const before = await readState();
    expect(getOccurrences(before.entries, "2026-08-14", "2026-09-13")).toHaveLength(2);

    expect(await saveRecurringLink(ownerId, linkInput(scheduled, actual))).toEqual({ id: actual.id });

    const state = await readState();
    expect(state.entries).toHaveLength(2);
    expect(state.entries.find((entry) => entry.id === scheduled.id)).toMatchObject({
      date: "2026-01-28",
      amount: 300_000,
    });
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      date: "2026-08-26",
      amount: 318_340,
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "matched",
    });
    const occurrences = getOccurrences(state.entries, "2026-08-14", "2026-09-13");
    expect(occurrences).toEqual([expect.objectContaining({
      sourceId: actual.id,
      occurrenceDate: "2026-08-26",
      scheduledDate: "2026-08-28",
      amount: 318_340,
      cadence: "fixed",
      recurringSourceId: scheduled.id,
      recurringMatch: "manual",
    })]);
    expect(occurrences.reduce((sum, entry) => sum + entry.amount, 0)).toBe(318_340);
  });

  it("rejects another user's recurring entry or actual transaction without changing either owner", async () => {
    const own = await createPair();
    const foreign = await createPair({ userId: strangerId });

    await expect(saveRecurringLink(ownerId, linkInput(foreign.scheduled, own.actual)))
      .rejects.toMatchObject({ status: 404, code: "ENTRY_NOT_FOUND" });
    await expect(saveRecurringLink(ownerId, linkInput(own.scheduled, foreign.actual)))
      .rejects.toMatchObject({ status: 404, code: "ENTRY_NOT_FOUND" });

    for (const userId of [ownerId, strangerId]) {
      const state = await readState(userId);
      expect(state.entries.every((entry) => entry.recurringDecision === null)).toBe(true);
      expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13")).toHaveLength(2);
    }
  });

  it("rejects a date that is near the actual withdrawal but is not a scheduled occurrence", async () => {
    const { scheduled, actual } = await createPair();

    await expect(saveRecurringLink(ownerId, {
      ...linkInput(scheduled, actual),
      occurrenceDate: "2026-08-27",
    })).rejects.toMatchObject({ status: 400, code: "INVALID_RECURRING_LINK" });

    const state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)?.recurringDecision).toBeNull();
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13")).toHaveLength(2);
  });

  it("allows only one actual transaction when two requests race to link the same occurrence", async () => {
    const { scheduled, actual } = await createPair();
    const secondActual = await createLedgerEntry(ownerId, actualInput({ date: "2026-08-27", amount: 320_000 }));

    const results = await Promise.allSettled([
      saveRecurringLink(ownerId, linkInput(scheduled, actual)),
      saveRecurringLink(ownerId, linkInput(scheduled, secondActual)),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.filter((result) => result.status === "rejected");
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({
      status: "rejected",
      reason: { status: 409, code: "RECURRING_LINK_EXISTS" },
    });
    const state = await readState();
    expect(state.entries.filter((entry) => entry.recurringDecision === "matched")).toHaveLength(1);
    const occurrences = getOccurrences(state.entries, "2026-08-14", "2026-09-13");
    expect(occurrences).toHaveLength(2);
    expect(occurrences.every((entry) => entry.sourceId !== scheduled.id)).toBe(true);
    expect(occurrences.reduce((sum, entry) => sum + entry.amount, 0)).toBe(638_340);
  });

  it("persists a separate decision to suppress automatic matching and clears it on request", async () => {
    const { scheduled, actual } = await createPair({ actual: {
      title: "관리비", amount: 300_000, date: "2026-08-28",
    } });
    let state = await readState();
    expect(getLedgerReconciliation(state.entries, "2026-08-14", "2026-09-13").matches)
      .toEqual([expect.objectContaining({ automatic: true })]);

    await saveRecurringLink(ownerId, { ...linkInput(scheduled, actual), decision: "separate" });
    state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "separate",
    });
    expect(getLedgerReconciliation(state.entries, "2026-08-14", "2026-09-13")).toMatchObject({
      matches: [], reviews: [],
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13")).toHaveLength(2);

    await saveRecurringLink(ownerId, { ...linkInput(scheduled, actual), decision: "clear" });
    state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      recurringEntryId: null,
      recurringOccurrenceDate: null,
      recurringDecision: null,
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13")).toHaveLength(1);
  });

  it("clears a manual match back to review and rejects a stale clear request", async () => {
    const { scheduled, actual } = await createPair();
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));

    await expect(saveRecurringLink(ownerId, {
      ...linkInput(scheduled, actual),
      occurrenceDate: "2026-07-28",
      decision: "clear",
    })).rejects.toMatchObject({ status: 409, code: "RECURRING_LINK_CHANGED" });
    expect((await readState()).entries.find((entry) => entry.id === actual.id)?.recurringDecision).toBe("matched");

    await saveRecurringLink(ownerId, { ...linkInput(scheduled, actual), decision: "clear" });
    const state = await readState();
    const reconciliation = getLedgerReconciliation(state.entries, "2026-08-14", "2026-09-13");
    expect(reconciliation.matches).toHaveLength(0);
    expect(reconciliation.reviews).toEqual([expect.objectContaining({
      scheduled: expect.objectContaining({ sourceId: scheduled.id, occurrenceDate: "2026-08-28" }),
      candidates: [expect.objectContaining({ sourceId: actual.id })],
    })]);
    expect(reconciliation.occurrences).toHaveLength(2);
  });

  it("preserves valid past links when a recurrence ends and clears links to removed future occurrences", async () => {
    const { scheduled, actual } = await createPair();
    const laterActual = await createLedgerEntry(ownerId, actualInput({ date: "2026-09-26", amount: 317_000 }));
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));
    await saveRecurringLink(ownerId, {
      ...linkInput(scheduled, laterActual),
      occurrenceDate: "2026-09-28",
    });

    await updateLedgerEntry(ownerId, scheduled.id, { endDate: "2026-08-31" });

    const state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "matched",
    });
    expect(state.entries.find((entry) => entry.id === laterActual.id)).toMatchObject({
      recurringEntryId: null,
      recurringOccurrenceDate: null,
      recurringDecision: null,
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13"))
      .toEqual([expect.objectContaining({ sourceId: actual.id, amount: 318_340 })]);
    expect(getOccurrences(state.entries, "2026-09-14", "2026-10-13"))
      .toEqual([expect.objectContaining({ sourceId: laterActual.id, amount: 317_000 })]);
  });

  it("restores the scheduled occurrence after the confirmed actual transaction is deleted", async () => {
    const { scheduled, actual } = await createPair();
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));

    expect(await deleteLedgerEntry(ownerId, actual.id)).toEqual({ id: actual.id });

    const state = await readState();
    expect(state.entries).toHaveLength(1);
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13"))
      .toEqual([expect.objectContaining({
        sourceId: scheduled.id,
        occurrenceDate: "2026-08-28",
        amount: 300_000,
      })]);
  });

  it("preserves a confirmed link through category edits and valid actual amount or date edits", async () => {
    const { scheduled, actual } = await createPair();
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));

    await updateLedgerEntry(ownerId, actual.id, { category: "개인 생활비" });
    expect((await readState()).entries.find((entry) => entry.id === actual.id)).toMatchObject({
      category: "개인 생활비",
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "matched",
    });

    await updateLedgerEntry(ownerId, actual.id, { amount: 319_000, date: "2026-08-29" });

    const state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      amount: 319_000,
      date: "2026-08-29",
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "matched",
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13"))
      .toEqual([expect.objectContaining({ sourceId: actual.id, amount: 319_000, occurrenceDate: "2026-08-29" })]);
  });

  it("clears an actual link when a bulk edit makes its payment method incompatible", async () => {
    const { scheduled, actual } = await createPair();
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));

    await updateLedgerEntriesBulk(ownerId, [actual.id], { paymentMethod: "credit-card" });

    const state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      paymentMethod: "credit-card",
      recurringEntryId: null,
      recurringOccurrenceDate: null,
      recurringDecision: null,
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13")).toHaveLength(2);
  });

  it("clears the existing link in the same write when an actual transaction becomes monthly", async () => {
    const { scheduled, actual } = await createPair();
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));

    const updated = await updateLedgerEntry(ownerId, actual.id, {
      repeat: "monthly",
      cadence: "fixed",
      occurrenceDay: 26,
    });

    expect(updated).toMatchObject({
      repeat: "monthly",
      recurringEntryId: null,
      recurringOccurrenceDate: null,
      recurringDecision: null,
    });
    const state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      repeat: "monthly",
      occurrenceDay: 26,
      recurringEntryId: null,
      recurringOccurrenceDate: null,
      recurringDecision: null,
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13")).toHaveLength(2);
  });
});

describe("recurring links across imports and backups", () => {
  it("keeps an import matching the first recurring date included and idempotent through duplicate scans", async () => {
    const scheduled = await createLedgerEntry(ownerId, recurringInput());
    const input = actualInput({ title: scheduled.title, amount: scheduled.amount, date: scheduled.date });
    const actual: LedgerEntry = {
      ...input,
      ...buildLedgerImportIdentity({
        source: "kb-bank",
        account: input.account,
        date: input.date,
        title: input.title,
        amount: input.amount,
        kind: input.kind,
        nativeId: input.sourceKey!,
      }),
    };
    const batch: LedgerImportBatch = {
      fileName: "recurring-first-payment.html",
      statementName: "반복 첫 회차 거래 검증",
      latestApprovedDate: scheduled.date,
      entries: [actual],
      reconciliations: [],
      fileHash: "recurring-first-payment-fixture",
    };
    expect(actual.duplicateKey).toBe(scheduled.duplicateKey);

    const preview = await previewLedgerImport(ownerId, "kb-bank", batch);
    expect(preview.entries).toEqual([expect.objectContaining({
      id: actual.id,
      duplicate: false,
      suspectedDuplicate: false,
      ignored: false,
    })]);
    expect((await readState()).entries).toHaveLength(1);
    expect(await commitLedgerImport(ownerId, "kb-bank", batch)).toMatchObject({
      importedCount: 1,
      skippedCount: 0,
      suspectedDuplicateCount: 0,
    });
    expect(await scanLedgerDuplicateCandidates(ownerId)).toEqual({ createdCount: 0 });

    let state = await readLedgerState(ownerId, {
      includeImportReview: true,
      includeClassificationSuggestions: false,
    });
    expect(state.entries).toHaveLength(2);
    expect(state.duplicateCandidates).toHaveLength(0);
    expect(state.importTombstones).toHaveLength(0);
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      aggregationStatus: "included",
      amount: scheduled.amount,
      date: scheduled.date,
    });
    const reconciliation = getLedgerReconciliation(state.entries, "2026-01-01", "2026-01-31");
    expect(reconciliation.matches).toEqual([expect.objectContaining({
      automatic: true,
      scheduled: expect.objectContaining({ sourceId: scheduled.id }),
      actual: expect.objectContaining({ sourceId: actual.id }),
    })]);
    expect(reconciliation.occurrences)
      .toEqual([expect.objectContaining({ sourceId: actual.id, amount: 300_000 })]);

    expect((await previewLedgerImport(ownerId, "kb-bank", batch)).entries)
      .toEqual([expect.objectContaining({ duplicate: true, suspectedDuplicate: false })]);
    expect(await commitLedgerImport(ownerId, "kb-bank", batch)).toMatchObject({
      importedCount: 0,
      skippedCount: 1,
      suspectedDuplicateCount: 0,
    });
    state = await readState();
    expect(state.entries).toHaveLength(2);
    expect(getOccurrences(state.entries, "2026-01-01", "2026-01-31"))
      .toEqual([expect.objectContaining({ sourceId: actual.id, amount: 300_000 })]);
  });

  it("validates backup references and restores all recurring link fields and actual values", async () => {
    vi.stubEnv("BACKUP_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    const { scheduled, actual } = await createPair();
    await saveRecurringLink(ownerId, linkInput(scheduled, actual));
    const envelope = await buildBackupEnvelope(ownerId);
    expect(envelope.data.ledgerEntries.find((entry) => entry.id === actual.id)).toMatchObject({
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "matched",
    });
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
    const missingReference = {
      ...envelope,
      data: {
        ...envelope.data,
        ledgerEntries: envelope.data.ledgerEntries.filter((entry) => entry.id !== scheduled.id),
      },
    };
    await expect(previewBackupRestore(ownerId, encryptSecret(JSON.stringify(missingReference), "BACKUP_ENCRYPTION_KEY")))
      .rejects.toMatchObject({ status: 400, code: "INVALID_BACKUP_RELATION" });

    await saveRecurringLink(ownerId, { ...linkInput(scheduled, actual), decision: "clear" });
    await updateLedgerEntry(ownerId, actual.id, { amount: 321_000 });
    const preview = await previewBackupRestore(ownerId, ciphertext);
    expect(preview.valid).toBe(true);
    expect(preview.changes.ledgerEntries.update).toBe(1);
    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);

    const state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({
      amount: 318_340,
      date: "2026-08-26",
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
      recurringDecision: "matched",
    });
    expect(getOccurrences(state.entries, "2026-08-14", "2026-09-13"))
      .toEqual([expect.objectContaining({ sourceId: actual.id, amount: 318_340, occurrenceDate: "2026-08-26" })]);
  });
});

describe("persisted loan amount and schedule consistency", () => {
  it("separates a legacy automatic pair across a banking closure longer than seven days", async () => {
    // Current recurring-holiday rules provide a nine-day closure without ad hoc holidays.
    const input = loanInput();
    const scheduled = await createLedgerEntry(ownerId, { ...input, date: "2082-10-03", occurrenceDay: 3,
      endDate: "2082-10-03", loan: { ...input.loan!, totalPaymentMonths: 1, paymentDay: 3 } });
    const actual = await createLedgerEntry(ownerId, actualInput({ title: scheduled.title, amount: scheduled.amount, date: "2082-10-03" }));
    let state = await readState();
    const before = getLedgerReconciliation(state.entries, "2082-10-03", "2082-10-12");
    expect(before.matches).toEqual([expect.objectContaining({ automatic: true,
      scheduled: expect.objectContaining({ contractualDate: "2082-10-03", occurrenceDate: "2082-10-12" }),
      actual: expect.objectContaining({ sourceId: actual.id }),
    })]);
    await saveRecurringLink(ownerId, { actualEntryId: actual.id, recurringEntryId: scheduled.id,
      occurrenceDate: "2082-10-03", decision: "separate" });
    state = await readState();
    expect(state.entries.find((entry) => entry.id === actual.id)).toMatchObject({ recurringDecision: "separate",
      recurringEntryId: scheduled.id, recurringOccurrenceDate: "2082-10-03" });
    const after = getLedgerReconciliation(state.entries, "2082-10-03", "2082-10-12");
    expect(after.matches).toEqual([]);
    expect(after.separated).toHaveLength(1);
    expect(after.occurrences).toEqual([
      expect.objectContaining({ sourceId: scheduled.id, occurrenceDate: "2082-10-12" }),
      expect.objectContaining({ sourceId: actual.id, occurrenceDate: "2082-10-03" }),
    ]);
  });

  it("saves and clears a rolled installment by its contractual identity after maturity", async () => {
    const input = loanInput();
    const scheduled = await createLedgerEntry(ownerId, { ...input, date: "2026-02-01", occurrenceDay: 31,
      endDate: "2026-02-28", loan: { ...input.loan!, totalPaymentMonths: 1, paymentDay: 31 } });
    const paid = await createLedgerEntry(ownerId, actualInput({ title: scheduled.title, amount: 109_000, date: "2026-03-03" }));
    const link = { actualEntryId: paid.id, recurringEntryId: scheduled.id, occurrenceDate: "2026-02-28", decision: "matched" as const };
    await saveRecurringLink(ownerId, link);
    await updateLedgerEntry(ownerId, scheduled.id, { title: "수정된 대출" });
    await updateLedgerEntry(ownerId, paid.id, { amount: 108_000 });
    let state = await readState();
    expect(state.entries.find((entry) => entry.id === paid.id)).toMatchObject({ recurringOccurrenceDate: "2026-02-28", recurringDecision: "matched" });
    expect(getOccurrences(state.entries, "2026-02-01", "2026-02-28")).toEqual([]);
    expect(getOccurrences(state.entries, "2026-03-01", "2026-03-31")).toEqual([expect.objectContaining({
      sourceId: paid.id, occurrenceDate: "2026-03-03", contractualDate: "2026-02-28", amount: 108_000,
    })]);
    await saveRecurringLink(ownerId, { ...link, decision: "clear" });
    state = await readState();
    expect(state.entries.find((entry) => entry.id === paid.id)?.recurringDecision).toBeNull();
    expect(getOccurrences(state.entries, "2026-03-01", "2026-03-31")).toHaveLength(2);
  });

  it.each(["matched", "separate"] as const)("keeps a persisted legacy %s decision across the shifted matching window", async (decision) => {
    const input = loanInput();
    const scheduled = await createLedgerEntry(ownerId, { ...input, date: "2026-10-01", occurrenceDay: 3,
      loan: { ...input.loan!, paymentDay: 3 } });
    const paid = await createLedgerEntry(ownerId, actualInput({ amount: 110_000, date: "2026-09-26" }));
    // Fixture of a decision persisted before bank-day adjustment was introduced.
    await getDb().update(ledgerEntries).set({ recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-10-03", recurringDecision: decision }).where(eq(ledgerEntries.id, paid.id));
    await updateLedgerEntry(ownerId, scheduled.id, { title: "대출 이름 변경" });
    await updateLedgerEntry(ownerId, paid.id, { category: "대출" });
    const state = await readState();
    expect(state.entries.find((entry) => entry.id === paid.id)).toMatchObject({ recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-10-03", recurringDecision: decision });
    const result = getLedgerReconciliation(state.entries, "2026-10-06", "2026-10-06");
    expect(result[decision === "matched" ? "matches" : "separated"]).toHaveLength(1);
    expect(result.occurrences).toHaveLength(decision === "matched" ? 0 : 1);
  });

  it("edits legacy loans outside the automatic calculation bounds without changing their amounts", async () => {
    const input = loanInput();
    const created = await createLedgerEntry(ownerId, { ...input, loan: {
      ...input.loan!, annualInterestRate: 101, totalPaymentMonths: 1_201,
    } });
    await updateLedgerEntry(ownerId, created.id, ledgerEntryPatchSchema.parse({ title: "수정한 기존 대출", loan: created.loan }));
    const saved = (await readState()).entries.find((row) => row.id === created.id)!;
    expect(saved).toMatchObject({ title: "수정한 기존 대출", amount: input.amount, loan: {
      annualInterestRate: 101, totalPaymentMonths: 1_201, monthlyPaymentAmount: input.amount,
    } });
    expect(saved.loan?.repaymentMethod).toBeUndefined();
  });

  it("persists the repayment method and recomputes automatic installments after term edits", async () => {
    const input = loanInput();
    const created = await createLedgerEntry(ownerId, { ...input, amount: 1, loan: {
      ...input.loan!, repaymentMethod: "equal-principal", annualInterestRate: 12, monthlyPaymentAmount: 1,
    } });
    let saved = (await readState()).entries.find((row) => row.id === created.id)!;
    expect(saved).toMatchObject({ amount: 112_000, loan: { repaymentMethod: "equal-principal", monthlyPaymentAmount: 112_000 } });
    expect(getOccurrences([saved], "2026-01-01", "2026-03-31").map((row) => row.amount)).toEqual([110_000, 111_000, 112_000]);

    await updateLedgerEntry(ownerId, saved.id, { loan: { ...saved.loan!, principalAmount: 2_400_000, totalPaymentMonths: 24 } });
    saved = (await readState()).entries.find((row) => row.id === created.id)!;
    expect(saved).toMatchObject({ amount: 124_000, loan: { monthlyPaymentAmount: 124_000 } });
    expect(getLoanMonthlyPayment(saved, "2026-02", "2026-02-01")).toMatchObject({ totalAmount: 123_000, principalAmount: 100_000, interestAmount: 23_000 });
    await expect(updateLedgerEntry(ownerId, saved.id, { amount: 120_000 })).rejects.toMatchObject({ code: "AUTOMATIC_LOAN_PAYMENT" });
    expect((await readState()).entries.find((row) => row.id === created.id)?.amount).toBe(124_000);
  });

  it("retains manually entered equal payments through ordinary edits and fresh reads", async () => {
    const input = loanInput();
    const created = await createLedgerEntry(ownerId, { ...input, amount: 106_619, loan: {
      ...input.loan!, repaymentMethod: "equal-payment", annualInterestRate: 12, monthlyPaymentAmount: 106_619,
    } });
    await updateLedgerEntry(ownerId, created.id, { amount: 107_000 });
    const saved = (await readState()).entries.find((row) => row.id === created.id)!;
    expect(saved).toMatchObject({ amount: 107_000, loan: { repaymentMethod: "equal-payment", monthlyPaymentAmount: 107_000 } });
    expect(getLoanMonthlyPayment(saved, "2026-01", "2026-01-01")).toMatchObject({ totalAmount: 107_000, principalAmount: 95_000, interestAmount: 12_000 });
  });

  it("restores the repayment method and monthly schedule from a backup", async () => {
    vi.stubEnv("BACKUP_ENCRYPTION_KEY", Buffer.alloc(32, 9).toString("base64"));
    const input = loanInput();
    const created = await createLedgerEntry(ownerId, { ...input, loan: { ...input.loan!, repaymentMethod: "equal-principal", annualInterestRate: 12 } });
    const envelope = await buildBackupEnvelope(ownerId);
    const ciphertext = encryptSecret(JSON.stringify(envelope), "BACKUP_ENCRYPTION_KEY");
    await updateLedgerEntry(ownerId, created.id, { loan: { ...created.loan!, repaymentMethod: "equal-payment" } });
    const preview = await previewBackupRestore(ownerId, ciphertext);
    await restoreEncryptedBackup(ownerId, ciphertext, preview.sha256);
    const saved = (await readState()).entries.find((row) => row.id === created.id)!;
    expect(saved.loan?.repaymentMethod).toBe("equal-principal");
    expect(getOccurrences([saved], "2026-01-01", "2026-03-31").map((row) => row.amount)).toEqual([110_000, 111_000, 112_000]);
  });

  it("synchronizes ordinary ledger edits into loan metadata and the resulting occurrences", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());

    await updateLedgerEntry(ownerId, loan.id, { amount: 90_000, occurrenceDay: 15 });

    const entry = (await readState()).entries.find((item) => item.id === loan.id)!;
    expect(entry).toMatchObject({
      amount: 90_000,
      occurrenceDay: 15,
      loan: { monthlyPaymentAmount: 90_000, paymentDay: 15 },
    });
    expect(getOccurrences([entry], "2026-01-01", "2026-01-31")).toHaveLength(0);
    expect(getOccurrences([entry], "2026-02-01", "2026-02-28"))
      .toEqual([expect.objectContaining({ amount: 90_000, contractualDate: "2026-02-15", occurrenceDate: "2026-02-19" })]);
    expect(getLoanMonthlyPayment(entry, "2026-02", "2026-03-01")).toMatchObject({
      contractualDate: "2026-02-15", dueDate: "2026-02-19",
      installmentNumber: 1,
      totalAmount: 90_000,
      principalAmount: 90_000,
      isPaid: true,
      paymentBasis: "schedule",
      actualDate: null,
    });
    expect(getEntryRecurrenceEndDate(entry)).toBe("2027-01-15");
  });

  it("synchronizes loan metadata edits back to the ledger amount and monthly day", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());

    await updateLedgerEntry(ownerId, loan.id, { loan: {
      ...loan.loan!, monthlyPaymentAmount: 105_000, paymentDay: 27,
    } });

    const entry = (await readState()).entries.find((item) => item.id === loan.id)!;
    expect(entry).toMatchObject({
      amount: 105_000,
      occurrenceDay: 27,
      loan: { monthlyPaymentAmount: 105_000, paymentDay: 27 },
    });
    expect(getOccurrences([entry], "2026-01-01", "2026-01-31"))
      .toEqual([expect.objectContaining({ amount: 105_000, occurrenceDate: "2026-01-27" })]);
    expect(getLoanMonthlyPayment(entry, "2026-01", "2026-01-31"))
      .toMatchObject({ dueDate: "2026-01-27", totalAmount: 105_000, installmentNumber: 1 });
  });

  it("rejects conflicting loan values atomically", async () => {
    const loan = await createLedgerEntry(ownerId, loanInput());

    await expect(updateLedgerEntry(ownerId, loan.id, {
      amount: 95_000,
      loan: { ...loan.loan!, monthlyPaymentAmount: 110_000 },
    })).rejects.toMatchObject({ status: 400, code: "INCONSISTENT_LOAN" });

    expect((await readState()).entries.find((entry) => entry.id === loan.id)).toMatchObject({
      amount: 110_000,
      occurrenceDay: 25,
      loan: { monthlyPaymentAmount: 110_000, paymentDay: 25 },
    });
  });
});

function recurringInput(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id: `recurring-${randomUUID()}`,
    title: "관리비",
    amount: 300_000,
    kind: "expense",
    cadence: "fixed",
    category: "공용 고정지출",
    date: "2026-01-28",
    repeat: "monthly",
    occurrenceDay: 28,
    account: "생활비 계좌",
    settled: true,
    paymentMethod: "bank-account",
    aggregationStatus: "included",
    source: "manual",
    ...overrides,
  };
}

function actualInput(overrides: Partial<LedgerEntry> = {}): LedgerEntry {
  const id = `actual-${randomUUID()}`;
  return recurringInput({
    id,
    title: "아파트 관리비 출금",
    amount: 318_340,
    cadence: "variable",
    date: "2026-08-26",
    repeat: "none",
    occurrenceDay: null,
    source: "kb-bank",
    sourceKey: `integration:${id}`,
    ...overrides,
  });
}

function loanInput(): LedgerEntry {
  return recurringInput({
    id: `loan-${randomUUID()}`,
    title: "통합 검증 대출",
    amount: 110_000,
    category: "대출",
    date: "2026-01-20",
    occurrenceDay: 25,
    loan: {
      loanKind: "amortized",
      principalAmount: 1_200_000,
      annualInterestRate: 5,
      totalPaymentMonths: 12,
      monthlyPaymentAmount: 110_000,
      paymentDay: 25,
    },
  });
}

async function createPair(options: { userId?: string; actual?: Partial<LedgerEntry> } = {}) {
  const userId = options.userId ?? ownerId;
  const scheduled = await createLedgerEntry(userId, recurringInput());
  const actual = await createLedgerEntry(userId, actualInput(options.actual));
  return { scheduled, actual };
}

function linkInput(scheduled: LedgerEntry, actual: LedgerEntry) {
  return {
    actualEntryId: actual.id,
    recurringEntryId: scheduled.id,
    occurrenceDate: "2026-08-28",
    decision: "matched" as const,
  };
}

function readState(userId = ownerId) {
  return readLedgerState(userId, { includeClassificationSuggestions: false });
}
