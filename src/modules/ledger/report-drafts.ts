import type { MonthlyLedgerReport, MonthlyLedgerReportContent } from "@/modules/ledger/report-types";

export type ReportEditorDraft = {
  reports: MonthlyLedgerReport[];
  selectedMonth: string;
  draft: MonthlyLedgerReportContent;
  amountDrafts: Record<string, string>;
  statusReset: boolean;
};

// One unsaved editor per account, only in this tab's memory. Keep the original
// saved revisions too so returning to a draft cannot overwrite a newer save.
const drafts = new Map<string, ReportEditorDraft>();

export function readReportDraft(userId: string) {
  return drafts.get(userId);
}

export function rememberReportDraft(userId: string, draft: ReportEditorDraft) {
  drafts.set(userId, draft);
}

export function forgetReportDraft(userId: string, expectedDraft?: MonthlyLedgerReportContent) {
  // A save that finishes after navigation must not discard newer local input.
  if (!expectedDraft || drafts.get(userId)?.draft === expectedDraft) drafts.delete(userId);
}
