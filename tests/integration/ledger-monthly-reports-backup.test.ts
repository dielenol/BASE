import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb, getPool } from "@/db/client";
import { ledgerEntries, ledgerMonthlyReports, users } from "@/db/schema";
import { encryptSecret, sha256 } from "@/lib/crypto";
import { buildBackupEnvelope, previewBackupRestore, restoreEncryptedBackup, verifyEncryptedBackup } from "@/modules/backups/service";
import { createLedgerEntry } from "@/modules/ledger/repository";
import { saveMonthlyReport } from "@/modules/ledger/report-repository";
import type { MonthlyLedgerReportContent } from "@/modules/ledger/report-types";

const owners: string[] = [];
const encrypted = (value: unknown) => encryptSecret(JSON.stringify(value), "BACKUP_ENCRYPTION_KEY");
const content = (month = "2026-11"): MonthlyLedgerReportContent => ({
  month, periodStart: "2026-10-25", periodEnd: "2026-11-24", salary: 3_000_000,
  rows: [{ id: "independent-rent-row", label: "월세 정산", amount: 500_000, details: "실제 지출과 별도로 작성한 내역" }],
  settledOn: "2026-11-25", sharedOn: "2026-11-26",
});
const reportRows = (userId: string) => getDb().select().from(ledgerMonthlyReports).where(eq(ledgerMonthlyReports.userId, userId));

beforeAll(() => vi.stubEnv("BACKUP_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64")));

async function fixture() {
  const [owner] = await getDb().insert(users).values({ email: `monthly-report-backup-${randomUUID()}@life-os.test` }).returning();
  owners.push(owner.id);
  const [report] = await getDb().insert(ledgerMonthlyReports).values({ userId: owner.id, month: "2026-11", content: content(), revision: 3 }).returning();
  return { userId: owner.id, report };
}

afterAll(async () => {
  try {
    for (const userId of owners) await getDb().delete(users).where(eq(users.id, userId));
  } finally {
    await getPool().end();
    vi.unstubAllEnvs();
  }
});

describe("monthly sharing report backups", () => {
  it("exports and restores a complete independent report alongside the actual ledger", async () => {
    const { userId, report } = await fixture();
    await createLedgerEntry(userId, {
      id: randomUUID(), title: "실제 월세", amount: 900_000, kind: "expense", cadence: "variable", category: "공용 고정지출",
      date: "2026-11-01", repeat: "none", account: "생활비", settled: false, source: "manual", aggregationStatus: "included",
    });
    const actualLedger = await getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId));
    const envelope = await buildBackupEnvelope(userId);
    expect(envelope.data.ledgerMonthlyReports).toEqual([report]);
    expect(envelope.data.ledgerEntries).toEqual(actualLedger);
    const ciphertext = encrypted(envelope);
    expect(verifyEncryptedBackup(ciphertext, userId).recordCounts.ledgerMonthlyReports).toBe(1);
    await getDb().update(ledgerMonthlyReports).set({ content: { ...content(), salary: 0, sharedOn: null }, revision: 4 }).where(eq(ledgerMonthlyReports.userId, userId));
    const preview = await previewBackupRestore(userId, ciphertext);
    expect(preview.changes.ledgerMonthlyReports).toEqual({ create: 0, update: 1, delete: 0, unchanged: 0 });
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    const [restored] = await reportRows(userId);
    expect(restored).toEqual({ ...report, revisionToken: expect.any(String) });
    expect(restored.revisionToken).not.toBe(report.revisionToken);
    expect(await getDb().select().from(ledgerEntries).where(eq(ledgerEntries.userId, userId))).toEqual(actualLedger);
    await expect(saveMonthlyReport(userId, { report: content(), expectedRevision: report.revision, expectedRevisionToken: report.revisionToken }))
      .rejects.toMatchObject({ status: 409, code: "REPORT_REVISION_CONFLICT" });
    await expect(saveMonthlyReport(userId, { report: content(), expectedRevision: restored.revision, expectedRevisionToken: restored.revisionToken }))
      .resolves.toMatchObject({ report: { revision: restored.revision + 1 } });
  });

  it("restores self-contained reports without requiring any actual ledger entry", async () => {
    const { userId, report } = await fixture();
    const envelope = await buildBackupEnvelope(userId);
    expect(envelope.data.ledgerEntries).toEqual([]);
    const ciphertext = encrypted(envelope);
    await getDb().delete(ledgerMonthlyReports).where(eq(ledgerMonthlyReports.userId, userId));
    const preview = await previewBackupRestore(userId, ciphertext);
    expect(preview.changes.ledgerMonthlyReports.create).toBe(1);
    await restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision);
    expect((await reportRows(userId))[0].content).toEqual(report.content);
  });

  it("preserves reports omitted by older backups, including subsequent edits, and clears explicit empty datasets", async () => {
    const { userId } = await fixture();
    const older = JSON.parse(JSON.stringify(await buildBackupEnvelope(userId))) as { data: Record<string, unknown[]> };
    delete older.data.ledgerMonthlyReports;
    const oldCiphertext = encrypted(older);
    const preview = await previewBackupRestore(userId, oldCiphertext);
    expect(preview.changes.ledgerMonthlyReports).toEqual({ create: 0, update: 0, delete: 0, unchanged: 1 });
    await getDb().update(ledgerMonthlyReports).set({ content: { ...content(), salary: 4_000_000 }, revision: 4 }).where(eq(ledgerMonthlyReports.userId, userId));
    const edited = await reportRows(userId);
    await restoreEncryptedBackup(userId, oldCiphertext, preview.sha256, preview.currentRevision);
    expect(await reportRows(userId)).toEqual(edited);
    const emptyCiphertext = encrypted({ ...older, data: { ...older.data, ledgerMonthlyReports: [] } });
    const emptyPreview = await previewBackupRestore(userId, emptyCiphertext);
    expect(emptyPreview.changes.ledgerMonthlyReports.delete).toBe(1);
    await restoreEncryptedBackup(userId, emptyCiphertext, emptyPreview.sha256, emptyPreview.currentRevision);
    expect(await reportRows(userId)).toEqual([]);
  });

  it("rejects stale previews after a report edit and retains the latest document", async () => {
    const { userId } = await fixture();
    const ciphertext = encrypted(await buildBackupEnvelope(userId));
    const preview = await previewBackupRestore(userId, ciphertext);
    await getDb().update(ledgerMonthlyReports).set({ revision: 4 }).where(eq(ledgerMonthlyReports.userId, userId));
    await expect(restoreEncryptedBackup(userId, ciphertext, preview.sha256, preview.currentRevision)).rejects.toMatchObject({ code: "BACKUP_PREVIEW_STALE" });
    expect((await reportRows(userId))[0].revision).toBe(4);
  });

  it("rejects foreign ownership, malformed reports and duplicate months before mutating any records", async () => {
    const { userId, report } = await fixture();
    const envelope = await buildBackupEnvelope(userId);
    for (const reports of [
      [{ ...report, userId: randomUUID() }],
      [{ ...report, month: "2026-12" }],
      [{ ...report, content: { ...content(), salary: -1 } }],
      [report, report],
    ]) {
      const ciphertext = encrypted({ ...envelope, data: { ...envelope.data, ledgerMonthlyReports: reports } });
      expect(() => verifyEncryptedBackup(ciphertext, userId)).toThrow();
      await expect(restoreEncryptedBackup(userId, ciphertext, sha256(ciphertext))).rejects.toMatchObject({ status: expect.any(Number) });
      expect(await reportRows(userId)).toEqual([report]);
    }
  });
});
