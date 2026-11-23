import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, gte, lte, sql } from "drizzle-orm";

import { getDb } from "@/db/client";
import { ledgerMonthlyReports } from "@/db/schema";
import { PublicHttpError } from "@/lib/errors";
import { monthlyLedgerReportContentSchema, reportSaveSchema, reportYearSchema, type ReportSaveInput } from "@/modules/ledger/report-schemas";
import type { MonthlyLedgerReport, ReportPageData } from "@/modules/ledger/report-types";

function toReport(row: typeof ledgerMonthlyReports.$inferSelect): MonthlyLedgerReport {
  return { ...monthlyLedgerReportContentSchema.parse(row.content), revision: row.revision, revisionToken: row.revisionToken, updatedAt: row.updatedAt.toISOString() };
}

export async function readMonthlyReports(userId: string, year: number): Promise<ReportPageData> {
  reportYearSchema.parse(year);
  const rows = await getDb().select().from(ledgerMonthlyReports).where(and(
    eq(ledgerMonthlyReports.userId, userId),
    gte(ledgerMonthlyReports.month, `${year}-01`), lte(ledgerMonthlyReports.month, `${year}-12`),
  )).orderBy(asc(ledgerMonthlyReports.month));
  return { reports: rows.map(toReport) };
}

export async function saveMonthlyReport(userId: string, input: ReportSaveInput): Promise<{ report: MonthlyLedgerReport }> {
  const parsed = reportSaveSchema.parse(input);
  const db = getDb();
  const values = { content: parsed.report, revisionToken: randomUUID(), updatedAt: new Date() };
  const [saved] = parsed.expectedRevision === null
    ? await db.insert(ledgerMonthlyReports).values({ userId, month: parsed.report.month, ...values })
      .onConflictDoNothing({ target: [ledgerMonthlyReports.userId, ledgerMonthlyReports.month] }).returning()
    : await db.update(ledgerMonthlyReports).set({ ...values, revision: sql`${ledgerMonthlyReports.revision} + 1` }).where(and(
      eq(ledgerMonthlyReports.userId, userId), eq(ledgerMonthlyReports.month, parsed.report.month),
      eq(ledgerMonthlyReports.revision, parsed.expectedRevision), eq(ledgerMonthlyReports.revisionToken, parsed.expectedRevisionToken!),
    )).returning();
  if (!saved) throw new PublicHttpError(409, "REPORT_REVISION_CONFLICT", "다른 화면에서 공유 장부가 변경되었습니다. 새로 불러온 뒤 다시 저장해주세요.");
  return { report: toReport(saved) };
}
