import type { Metadata } from "next";

import { LedgerNavigation } from "@/components/ledger-navigation";
import { LedgerRecurringManager } from "@/components/ledger-recurring-manager";
import { requirePageUser } from "@/modules/auth/page";
import { readLedgerState } from "@/modules/ledger/repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "반복·대출" };

export default async function LedgerRecurringPage() {
  const user = await requirePageUser();
  const state = await readLedgerState(user.id, { includeClassificationSuggestions: false });
  return <><LedgerNavigation /><LedgerRecurringManager state={state} today={getDateKey(new Date(), user.timeZone)} /></>;
}
