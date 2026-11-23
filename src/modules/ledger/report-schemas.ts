import { z } from "zod";

import { dateKeySchema } from "@/lib/validation";

export const REPORT_LIMITS = { minYear: 1900, maxYear: 9998, maxRows: 50, maxLabelLength: 60, maxDetailsLength: 500, maxAmount: 2_147_483_647 } as const;
export const reportYearSchema = z.number().int().min(REPORT_LIMITS.minYear).max(REPORT_LIMITS.maxYear);
export const reportMonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
  .refine((month) => reportYearSchema.safeParse(Number(month.slice(0, 4))).success, "보고 월을 확인해주세요.");
const reportDateSchema = dateKeySchema.refine((date) => Number(date.slice(0, 4)) >= REPORT_LIMITS.minYear, "날짜를 확인해주세요.");
const moneySchema = z.number().int().min(0).max(REPORT_LIMITS.maxAmount);
export const monthlyLedgerReportRowSchema = z.object({
  id: z.string().trim().min(1).max(100),
  label: z.string().trim().min(1).max(REPORT_LIMITS.maxLabelLength),
  amount: moneySchema,
  details: z.string().max(REPORT_LIMITS.maxDetailsLength),
}).strict();
export const monthlyLedgerReportContentSchema = z.object({
  month: reportMonthSchema,
  periodStart: reportDateSchema,
  periodEnd: reportDateSchema,
  salary: moneySchema,
  rows: z.array(monthlyLedgerReportRowSchema).max(REPORT_LIMITS.maxRows)
    .refine((rows) => new Set(rows.map((row) => row.id)).size === rows.length, "항목 ID가 중복되었습니다."),
  settledOn: reportDateSchema.nullable(),
  sharedOn: reportDateSchema.nullable(),
}).strict().refine((report) => report.periodStart <= report.periodEnd, "기간의 시작일은 종료일보다 늦을 수 없습니다.");
export const reportSaveSchema = z.object({
  report: monthlyLedgerReportContentSchema,
  expectedRevision: z.number().int().positive().max(2_147_483_646).nullable(),
  expectedRevisionToken: z.uuid().nullable(),
}).strict().refine((input) => (input.expectedRevision === null) === (input.expectedRevisionToken === null), "문서 버전과 확인 토큰이 일치하지 않습니다.");
export type ReportSaveInput = z.infer<typeof reportSaveSchema>;
