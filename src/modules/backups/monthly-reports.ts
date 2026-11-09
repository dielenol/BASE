import { z } from "zod";

import { PublicHttpError } from "@/lib/errors";
import { monthlyLedgerReportContentSchema, reportMonthSchema } from "@/modules/ledger/report-schemas";

const reportBackupSchema = z.object({
  userId: z.uuid(),
  month: reportMonthSchema,
  content: monthlyLedgerReportContentSchema,
  revision: z.number().int().positive().max(2_147_483_647),
  revisionToken: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
}).strict().refine((row) => row.month === row.content.month);

const reportsBackupSchema = z.array(reportBackupSchema).refine((rows) =>
  new Set(rows.map((row) => `${row.userId}:${row.month}`)).size === rows.length);

/** Reports are self-contained documents, independent of actual ledger entries. */
export function validateMonthlyReportBackup(data: Record<string, unknown[]>) {
  if (!Object.hasOwn(data, "ledgerMonthlyReports")) return;
  const result = reportsBackupSchema.safeParse(data.ledgerMonthlyReports);
  if (!result.success) {
    throw new PublicHttpError(400, "INVALID_MONTHLY_REPORT_BACKUP", "월별 공유 내역 백업 형식이 유효하지 않습니다.");
  }
  data.ledgerMonthlyReports = result.data;
}
