import { describe, expect, it } from "vitest";

import { createDefaultReport } from "@/modules/ledger/report-domain";
import { monthlyLedgerReportContentSchema, reportSaveSchema, reportYearSchema } from "@/modules/ledger/report-schemas";

const report = () => createDefaultReport("2026-08");
describe("manual sharing report validation", () => {
  it("accepts zero amounts, custom rows/period and independently checked completion dates", () => {
    expect(monthlyLedgerReportContentSchema.parse(report())).toEqual(report());
    expect(monthlyLedgerReportContentSchema.safeParse({ ...report(), rows: [], periodStart: "2026-07-01", periodEnd: "2026-09-30", settledOn: null, sharedOn: "2026-08-01" }).success).toBe(true);
    expect(reportSaveSchema.safeParse({ report: report(), expectedRevision: 1, expectedRevisionToken: "00000000-0000-4000-8000-000000000001" }).success).toBe(true);
  });

  it.each([
    { month: "1899-12" }, { month: "9999-01" }, { month: "2026-00" }, { month: "2026-8" },
    { periodStart: "2026-02-29" }, { periodEnd: "2026-09-31" }, { settledOn: "2026-02-30" }, { sharedOn: "yesterday" },
    { periodStart: "2026-10-01" }, { salary: -1 }, { salary: 0.1 }, { salary: 2_147_483_648 },
    { userId: "forged" }, { revision: 1 },
  ])("rejects invalid or server-owned fields: %j", (change) => {
    expect(monthlyLedgerReportContentSchema.safeParse({ ...report(), ...change }).success).toBe(false);
  });

  it("rejects duplicate rows, oversized content and invalid row amounts", () => {
    const row = report().rows[0];
    const invalidRows = [[row, row], [{ ...row, amount: -1 }], [{ ...row, amount: 1.5 }], [{ ...row, amount: 2_147_483_648 }], [{ ...row, details: "x".repeat(501) }], [{ ...row, label: "x".repeat(61) }], [{ ...row, label: " " }], [{ ...row, id: "" }], [{ ...row, extra: true }], Array.from({ length: 51 }, (_, index) => ({ ...row, id: String(index) }))];
    for (const rows of invalidRows) expect(monthlyLedgerReportContentSchema.safeParse({ ...report(), rows }).success).toBe(false);
  });

  it("requires both CAS fields or neither and validates years strictly", () => {
    const input = { report: report(), expectedRevision: null, expectedRevisionToken: null };
    expect(reportSaveSchema.safeParse(input).success).toBe(true);
    for (const change of [{ expectedRevision: 1 }, { expectedRevisionToken: "00000000-0000-4000-8000-000000000001" }, { expectedRevision: 0 }, { extra: true }]) {
      expect(reportSaveSchema.safeParse({ ...input, ...change }).success).toBe(false);
    }
    for (const year of [1899, 9999, 2026.5, "2026", NaN]) expect(reportYearSchema.safeParse(year).success).toBe(false);
  });
});
