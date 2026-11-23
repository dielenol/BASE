import { reportMonthSchema } from "@/modules/ledger/report-schemas";
import type { MonthlyLedgerReportContent } from "@/modules/ledger/report-types";

export const DEFAULT_REPORT_LABELS = ["공용생활비", "공용고정지출", "개인식비/카페", "개인생활비", "교통비", "개인고정지출", "통신비", "의료비", "대출비", "보험비", "문화비(공용)", "문화비(개인)", "가족행사/용돈", "경조사/개인선물", "기타"] as const;

export function shiftReportMonth(month: string, offset: number): string {
  reportMonthSchema.parse(month);
  if (!Number.isSafeInteger(offset)) throw new RangeError("월 이동 값은 정수여야 합니다.");
  const [year, monthNumber] = month.split("-").map(Number);
  const totalMonths = year * 12 + monthNumber - 1 + offset;
  const result = `${String(Math.floor(totalMonths / 12)).padStart(4, "0")}-${String(((totalMonths % 12) + 12) % 12 + 1).padStart(2, "0")}`;
  return reportMonthSchema.parse(result);
}

export function createDefaultReport(month: string): MonthlyLedgerReportContent {
  reportMonthSchema.parse(month);
  const [year, monthNumber] = month.split("-").map(Number);
  const nextMonth = monthNumber === 12 ? `${year + 1}-01` : `${year}-${String(monthNumber + 1).padStart(2, "0")}`;
  return {
    month, periodStart: `${month}-14`, periodEnd: `${nextMonth}-13`, salary: 0,
    rows: DEFAULT_REPORT_LABELS.map((label, index) => ({ id: `report-row-${index + 1}`, label, amount: 0, details: "" })),
    settledOn: null, sharedOn: null,
  };
}

export function getReportTotals(report: Pick<MonthlyLedgerReportContent, "salary" | "rows">): { expense: number; balance: number } {
  const expense = report.rows.reduce((sum, row) => sum + row.amount, 0);
  return { expense, balance: report.salary - expense };
}
