import { describe, expect, it } from "vitest";

import { matchImportedCreditCardId } from "@/modules/ledger/repository";

const cards = [
  { id: "hyundai-m", name: "현대카드 M" },
  { id: "kb-check", name: "KB국민 체크카드" },
];

describe("matchImportedCreditCardId", () => {
  it("links a statement account to the card it names", () => {
    expect(matchImportedCreditCardId("현대카드 M", cards)).toBe("hyundai-m");
    expect(matchImportedCreditCardId("현대카드 M BOOST", cards)).toBe("hyundai-m");
    expect(matchImportedCreditCardId("현대카드m", cards)).toBe("hyundai-m");
  });

  it("leaves an ambiguous account unlinked rather than guessing", () => {
    const ambiguous = [
      { id: "a", name: "현대카드 M" },
      { id: "b", name: "현대카드 M BOOST" },
    ];

    expect(matchImportedCreditCardId("현대카드 M BOOST", ambiguous)).toBeNull();
  });

  it("ignores cards whose name is too short to identify anything", () => {
    expect(matchImportedCreditCardId("현대카드 M", [{ id: "m", name: "M" }])).toBeNull();
    expect(matchImportedCreditCardId("현대카드 M", [{ id: "c", name: "카드" }])).toBeNull();
  });

  it("returns null for an unmatched or unusable account", () => {
    expect(matchImportedCreditCardId("삼성카드", cards)).toBeNull();
    expect(matchImportedCreditCardId("", cards)).toBeNull();
    expect(matchImportedCreditCardId("현대카드 M", [])).toBeNull();
  });
});
