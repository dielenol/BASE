import type { Metadata } from "next";

import { LedgerNavigation } from "@/components/ledger-navigation";
import { LedgerScenarioPlanner } from "@/components/ledger-scenario-planner";
import { requirePageUser } from "@/modules/auth/page";
import { readScenarioPageData } from "@/modules/ledger/scenario-repository";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "지출 시나리오 비교" };

export default async function LedgerScenariosPage() {
  const user = await requirePageUser();
  const today = getDateKey(new Date(), user.timeZone);
  const data = await readScenarioPageData(user.id, today);
  return <><LedgerNavigation /><LedgerScenarioPlanner initialData={data} today={today} /></>;
}
