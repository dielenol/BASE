import type { Metadata } from "next";

import { LedgerDashboard } from "@/components/ledger-dashboard";
import { LedgerNavigation } from "@/components/ledger-navigation";
import { dateKeySchema } from "@/lib/validation";
import { requirePageUser } from "@/modules/auth/page";
import { getAccountingMonthKey, getMonthEnd, getMonthStart } from "@/modules/ledger/domain";
import { getLedgerAnalyticsReadPeriod } from "@/modules/ledger/read-period";
import { getLedgerEntry, readLedgerPeriodState } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "가계" };

export default async function LedgerPage({ searchParams }: PageProps<"/ledger">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const selectedMonth =
    typeof params.month === "string" && dateKeySchema.safeParse(`${params.month}-01`).success
      ? params.month
      : getAccountingMonthKey();
  const periodStart =
    typeof params.periodStart === "string" && dateKeySchema.safeParse(params.periodStart).success
      ? params.periodStart
      : getMonthStart(selectedMonth);
  const periodEnd =
    typeof params.periodEnd === "string" && dateKeySchema.safeParse(params.periodEnd).success
      ? params.periodEnd
      : getMonthEnd(selectedMonth);
  const state = await readLedgerPeriodState(
    user.id,
    getLedgerAnalyticsReadPeriod(selectedMonth, periodStart, periodEnd),
    { includeImportReview: true },
  );

  const entryId = typeof params.entryId === "string" ? params.entryId : undefined;
  const linkedEntry = entryId ? await getLedgerEntry(user.id, entryId) : undefined;

  return (
    <>
      <LedgerNavigation />
      <LedgerDashboard
        state={state}
        linkedEntry={linkedEntry}
        linkedEntryId={entryId}
        selectedMonth={selectedMonth}
        periodStart={periodStart}
        periodEnd={periodEnd}
        today={getDateKey(new Date(), user.timeZone)}
      />
    </>
  );
}
