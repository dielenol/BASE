import type { Metadata } from "next";

import { LedgerMonthlyReports } from "@/components/ledger-monthly-reports";
import { LedgerNavigation } from "@/components/ledger-navigation";
import { requirePageUser } from "@/modules/auth/page";
import { readMonthlyReports } from "@/modules/ledger/report-repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "월별 공유 장부" };

export default async function LedgerReportsPage() {
  const user = await requirePageUser();
  const today = getDateKey(new Date(), user.timeZone);
  const data = await readMonthlyReports(user.id, Number(today.slice(0, 4)));
  return <><LedgerNavigation /><LedgerMonthlyReports key={user.id} initialData={data} today={today} userId={user.id} /></>;
}
