import { describe, expect, it } from "vitest";

import { createDefaultReport } from "@/modules/ledger/report-domain";
import { getReportExportRows, getReportText } from "@/modules/ledger/report-export";

describe("monthly report sharing output", () => {
  it("exports the edited amounts and totals without completion metadata", () => {
    const report = {
      ...createDefaultReport("2026-08"),
      salary: 3_288_441,
      rows: [{ id: "private-row-id", label: "생활비", amount: 157_240, details: "식사" }],
      settledOn: "2026-09-15",
      sharedOn: "2026-09-16",
      revision: 7,
      revisionToken: "private-revision-token",
    };
    expect(getReportExportRows(report)).toEqual([
      ["8월 월급", 3_288_441, ""],
      ["생활비", 157_240, "식사"],
      ["지출 합계", 157_240, ""],
      ["잔액", 3_131_201, ""],
    ]);
    const text = getReportText(report);
    expect(text).toContain("2026-08-14 ~ 2026-09-13");
    expect(text).toContain("생활비\t157,240\t식사");
    for (const hidden of [report.settledOn, report.sharedOn, report.revisionToken, report.rows[0].id]) {
      expect(text).not.toContain(hidden);
    }
  });

  it("keeps copied text tabular with multiline notes and negative balances", () => {
    const report = {
      ...createDefaultReport("2026-12"),
      rows: [{ id: "row", label: "항목\t추가", amount: 200, details: "첫째\n둘째\r\n셋째" }],
    };
    const text = getReportText(report);
    expect(text).toContain("항목 추가\t200\t첫째 둘째 셋째");
    expect(text).toContain("잔액\t-200\t");
    expect(text.split("\n")).toHaveLength(7);
    expect(report.rows[0].details).toBe("첫째\n둘째\r\n셋째");
  });
});
