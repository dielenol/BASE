import type { Metadata } from "next";

import { LedgerCashflowPlanner } from "@/components/ledger-cashflow-planner";
import { LedgerNavigation } from "@/components/ledger-navigation";
import { requirePageUser } from "@/modules/auth/page";
import { normalizeAvailableItems } from "@/modules/ledger/cashflow";
import { getAccountingMonthKey, getMonthEnd } from "@/modules/ledger/domain";
import { readAvailableItems, readLedgerState } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "가용현금" };

export default async function LedgerCashflowPage() {
  const user = await requirePageUser();
  const today = getDateKey(new Date(), user.timeZone);
  const [state, rawItems] = await Promise.all([
    readLedgerState(user.id, { includeClassificationSuggestions: false }),
    readAvailableItems(user.id),
  ]);
  const items = normalizeAvailableItems(rawItems, today);

  return (
    <>
      <LedgerNavigation />
      <LedgerCashflowPlanner
        state={state}
        initialItems={items}
        today={today}
        defaultEndDate={getMonthEnd(getAccountingMonthKey(today))}
      />
    </>
  );
}
