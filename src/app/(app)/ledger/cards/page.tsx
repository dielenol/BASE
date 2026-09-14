import type { Metadata } from "next";

import { LedgerCreditCardBenefitGuide } from "@/components/ledger-credit-card-benefit-guide";
import { LedgerCreditCardManager } from "@/components/ledger-credit-card-manager";
import { LedgerCardImportLinks } from "@/components/ledger-card-import-links";
import { LedgerCardMonthlyOverview } from "@/components/ledger-card-monthly-overview";
import { LedgerNavigation } from "@/components/ledger-navigation";
import { requirePageUser } from "@/modules/auth/page";
import { readAvailableItems, readLedgerState } from "@/modules/ledger/repository";
import { getEntryCreditCard } from "@/modules/ledger/domain";
import { getDateKey } from "@/modules/tasks/domain";

export const metadata: Metadata = { title: "신용카드" };

export default async function LedgerCardsPage() {
  const user = await requirePageUser();
  const [state, availableItems] = await Promise.all([
    readLedgerState(user.id, { includeClassificationSuggestions: false }),
    readAvailableItems(user.id),
  ]);
  const usageCounts = Object.fromEntries(
    state.creditCards.map((card) => [
      card.id,
      state.entries.filter((entry) => getEntryCreditCard(entry, state.creditCards)?.id === card.id).length +
        availableItems.filter((item) => item.creditCardId === card.id).length,
    ]),
  );

  return (
    <>
      <LedgerNavigation />
      <LedgerCreditCardManager creditCards={state.creditCards} usageCounts={usageCounts} />
      <LedgerCardImportLinks state={state} />
      <LedgerCardMonthlyOverview state={state} today={getDateKey(new Date(), user.timeZone)} />
      <LedgerCreditCardBenefitGuide creditCards={state.creditCards} />
    </>
  );
}
