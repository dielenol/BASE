import type { Metadata } from "next";

import { LedgerDashboard } from "@/components/ledger-dashboard";
import { LedgerNavigation } from "@/components/ledger-navigation";
import { requirePageUser } from "@/modules/auth/page";
import { getAccountingMonthKey, getMonthEnd, getMonthStart } from "@/modules/ledger/domain";
import { readLedgerState } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "가계" };

export default async function LedgerPage({ searchParams }: PageProps<"/ledger">) {
  const user = await requirePageUser();
  const params = await searchParams;
  const selectedMonth =
    typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : getAccountingMonthKey();
  const periodStart =
    typeof params.periodStart === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.periodStart)
      ? params.periodStart
      : getMonthStart(selectedMonth);
  const periodEnd =
    typeof params.periodEnd === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.periodEnd)
      ? params.periodEnd
      : getMonthEnd(selectedMonth);
  const state = await readLedgerState(user.id, { includeImportReview: true });

  return (
    <>
      <LedgerNavigation />
      <LedgerDashboard
        state={state}
        selectedMonth={selectedMonth}
        periodStart={periodStart}
        periodEnd={periodEnd}
        today={getDateKey(new Date(), user.timeZone)}
      />
    </>
  );
}
