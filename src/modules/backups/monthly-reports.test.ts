import { describe, expect, it } from "vitest";

import { validateMonthlyReportBackup } from "@/modules/backups/monthly-reports";

function report() {
  return {
    userId: "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
    month: "2026-11",
    content: {
      month: "2026-11", periodStart: "2026-10-25", periodEnd: "2026-11-24", salary: 3_000_000,
      rows: [{ id: "rent", label: "월세", amount: 500_000, details: "직접 작성한 정산 내역" }],
      settledOn: "2026-11-25", sharedOn: "2026-11-26",
    },
    revision: 3, revisionToken: "aa8c0178-2a11-4ac9-b417-c662514abeb5",
    createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-02T00:00:00.000Z",
  };
}

describe("monthly report backup validation", () => {
  it("preserves omission for old backups and accepts explicit empty reports", () => {
    const old = { ledgerEntries: [] };
    validateMonthlyReportBackup(old);
    expect(old).not.toHaveProperty("ledgerMonthlyReports");
    expect(() => validateMonthlyReportBackup({ ledgerMonthlyReports: [] })).not.toThrow();
  });

  it("accepts self-contained reports without actual ledger references", () => {
    const data = { ledgerEntries: [], ledgerMonthlyReports: [report(), { ...report(), month: "2026-12", content: { ...report().content, month: "2026-12" } }] };
    validateMonthlyReportBackup(data);
    expect(data.ledgerMonthlyReports).toHaveLength(2);
    expect(data.ledgerMonthlyReports[0].content.rows[0].details).toBe("직접 작성한 정산 내역");
  });

  it("rejects duplicate document keys and a mismatch between storage and content month", () => {
    expect(() => validateMonthlyReportBackup({ ledgerMonthlyReports: [report(), report()] })).toThrow("월별 공유 내역 백업");
    expect(() => validateMonthlyReportBackup({ ledgerMonthlyReports: [{ ...report(), month: "2026-12" }] })).toThrow("월별 공유 내역 백업");
  });

  it("rejects malformed metadata, financial data, dates and extra fields", () => {
    for (const row of [
      { ...report(), userId: "bad-owner" },
      { ...report(), month: "2026-13" },
      { ...report(), revision: 0 },
      { ...report(), revision: 2_147_483_648 },
      { ...report(), revisionToken: "bad-token" },
      { ...report(), createdAt: "bad-date" },
      { ...report(), runtimeField: true },
      { ...report(), content: { ...report().content, salary: -1 } },
      { ...report(), content: { ...report().content, settledOn: "2026-02-30" } },
      { ...report(), content: { ...report().content, sharedOn: "bad-date" } },
      { ...report(), content: { ...report().content, periodStart: "2026-12-01" } },
      { ...report(), content: { ...report().content, extraField: true } },
      { ...report(), content: { ...report().content, rows: [{ ...report().content.rows[0], amount: -1 }] } },
    ]) {
      expect(() => validateMonthlyReportBackup({ ledgerMonthlyReports: [row] })).toThrow("월별 공유 내역 백업");
    }
  });
});
