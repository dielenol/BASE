import type { CreditCard } from "@/modules/ledger/domain";

// Product information is shared by the benefit guide and payment selectors.
// Billing dates belong to each registered card and must be entered by its owner.
export const CREDIT_CARD_CATALOG = [
  { id: "hyundai-z-work-edition2", name: "Z work Edition2" },
  { id: "hyundai-smilecard-edition2", name: "SmileCard Edition2" },
  { id: "hyundai-nexon", name: "넥슨 현대카드" },
  { id: "hyundai-naver", name: "네이버 현대카드" },
  { id: "hyundai-zero-edition2-discount", name: "현대카드 ZERO Edition2(할인형)" },
] as const;

export type CreditCardCatalogId = (typeof CREDIT_CARD_CATALOG)[number]["id"];

export function findRegisteredCatalogCard(creditCards: readonly CreditCard[], name: string) {
  const normalizedName = name.trim().toLowerCase();
  return creditCards.find((card) => card.name.trim().toLowerCase() === normalizedName);
}
