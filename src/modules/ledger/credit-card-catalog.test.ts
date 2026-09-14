import { describe, expect, it } from "vitest";

import { findRegisteredCatalogCard } from "@/modules/ledger/credit-card-catalog";
import type { CreditCard } from "@/modules/ledger/domain";

const card: CreditCard = {
  id: "card", name: "네이버 현대카드", statementClosingDay: 25, paymentDay: 14,
};

describe("findRegisteredCatalogCard", () => {
  it("prefers a saved product identity over a matching display name", () => {
    const renamed = { ...card, id: "renamed", name: "생활비 카드", catalogCardId: "hyundai-naver" };
    expect(findRegisteredCatalogCard([card, renamed], "hyundai-naver")).toBe(renamed);
    expect(findRegisteredCatalogCard([
      { ...card, catalogCardId: "hyundai-nexon" },
    ], "hyundai-naver")).toBeUndefined();
  });

  it("recognizes one unlinked legacy name but leaves ambiguous matches unassigned", () => {
    const legacy = { ...card, name: " 네이버 현대카드 " };
    expect(findRegisteredCatalogCard([legacy], "hyundai-naver")).toBe(legacy);
    expect(findRegisteredCatalogCard([card, { ...legacy, id: "second" }], "hyundai-naver"))
      .toBeUndefined();
  });
});
