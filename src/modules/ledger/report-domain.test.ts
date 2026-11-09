import { describe, expect, it } from "vitest";

import { createDefaultReport, DEFAULT_REPORT_LABELS, getReportTotals, shiftReportMonth } from "@/modules/ledger/report-domain";

describe("monthly sharing report", () => {
  it("starts with fifteen editable empty rows and the 14th to 13th period", () => {
    const report = createDefaultReport("2026-08");
    expect(report).toMatchObject({ month: "2026-08", periodStart: "2026-08-14", periodEnd: "2026-09-13", salary: 0, settledOn: null, sharedOn: null });
    expect(report.rows.map((row) => row.label)).toEqual(DEFAULT_REPORT_LABELS);
    expect(report.rows).toHaveLength(15);
    expect(new Set(report.rows.map((row) => row.id)).size).toBe(15);
    expect(report.rows.every((row) => row.amount === 0 && row.details === "")).toBe(true);
    report.rows[0].amount = 100;
    expect(createDefaultReport("2026-08").rows[0].amount).toBe(0);
  });

  it("rolls periods and navigation across years, including the maximum report year", () => {
    expect(createDefaultReport("2026-12").periodEnd).toBe("2027-01-13");
    expect(createDefaultReport("9998-12").periodEnd).toBe("9999-01-13");
    expect(shiftReportMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftReportMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftReportMonth("2026-01", 24)).toBe("2028-01");
    expect(() => shiftReportMonth("1900-01", -1)).toThrow();
    expect(() => shiftReportMonth("9998-12", 1)).toThrow();
    expect(() => shiftReportMonth("2026-01", 0.5)).toThrow();
    expect(() => createDefaultReport("2026-13")).toThrow();
  });

  it("totals all manual rows and preserves negative balances", () => {
    const report = createDefaultReport("2026-08");
    expect(getReportTotals(report)).toEqual({ expense: 0, balance: 0 });
    report.salary = 100;
    report.rows[0].amount = 200;
    report.rows[1].amount = 50;
    expect(getReportTotals(report)).toEqual({ expense: 250, balance: -150 });
  });
});
