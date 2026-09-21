import type { CreditCard } from "@/modules/ledger/domain";

// Product information is shared by the benefit guide and payment selectors.
// Billing dates belong to each registered card and must be entered by its owner.
export const CREDIT_CARD_CATALOG = [
  { id: "hyundai-z-work-edition2", name: "Z work Edition2", annualFee: 20_000, minimumPerformance: 500_000 },
  { id: "hyundai-smilecard-edition2", name: "SmileCard Edition2", annualFee: 10_000, minimumPerformance: 0 },
  { id: "hyundai-nexon", name: "넥슨 현대카드", annualFee: 10_000, minimumPerformance: 300_000 },
  { id: "hyundai-naver", name: "네이버 현대카드", annualFee: 10_000, minimumPerformance: 300_000 },
  { id: "hyundai-zero-edition2-discount", name: "현대카드 ZERO Edition2(할인형)", annualFee: 10_000, minimumPerformance: 0 },
] as const;

export type CreditCardCatalogId = (typeof CREDIT_CARD_CATALOG)[number]["id"];

export function findRegisteredCatalogCard(creditCards: readonly CreditCard[], catalogCardId: CreditCardCatalogId) {
  const registered = creditCards.find((card) => card.catalogCardId === catalogCardId);
  if (registered) return registered;

  // Backups made before catalog identities existed can still contain unlinked cards.
  // Only adopt an unambiguous name match; another product's identity takes precedence.
  const product = CREDIT_CARD_CATALOG.find((card) => card.id === catalogCardId);
  if (!product) return undefined;
  const name = product.name.toLowerCase();
  const legacyCards = creditCards.filter((card) => !card.catalogCardId && card.name.trim().toLowerCase() === name);
  return legacyCards.length === 1 ? legacyCards[0] : undefined;
}

export function summarizeRegisteredCards(creditCards: readonly CreditCard[]) {
  const products = CREDIT_CARD_CATALOG.filter((product) => findRegisteredCatalogCard(creditCards, product.id));
  return {
    count: creditCards.length,
    knownCount: products.length,
    unknownCount: creditCards.length - products.length,
    annualFee: products.reduce((total, product) => total + product.annualFee, 0),
    minimumPerformance: products.reduce((total, product) => total + product.minimumPerformance, 0),
  };
}
