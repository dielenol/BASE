export type MonthlyLedgerReportRow = {
  id: string;
  label: string;
  amount: number;
  details: string;
};

export type MonthlyLedgerReportContent = {
  month: string;
  periodStart: string;
  periodEnd: string;
  salary: number;
  rows: MonthlyLedgerReportRow[];
  settledOn: string | null;
  sharedOn: string | null;
};

export type MonthlyLedgerReport = MonthlyLedgerReportContent & {
  revision: number;
  revisionToken: string;
  updatedAt: string;
};

export type ReportPageData = { reports: MonthlyLedgerReport[] };
