import { describe, expect, it } from "vitest";

import { matchImportedCreditCardId } from "@/modules/ledger/repository";
import { creditCardImportLinkSchema, creditCardSchema, ledgerBulkUpdateSchema } from "@/modules/ledger/schemas";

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

  it("uses an exact saved masked identity before legacy card-name matching", () => {
    const account = "현대카드 9***-****-****-111*";
    const linkedCards = [
      { id: "generic", name: "현대카드" },
      { id: "naver", name: "네이버 현대카드", importAccounts: [account] },
    ];
    expect(matchImportedCreditCardId(account, linkedCards)).toBe("naver");
    expect(matchImportedCreditCardId("현대카드 9***-****-****-112*", linkedCards)).toBeNull();
    expect(matchImportedCreditCardId(account.replace(" ", "  "), linkedCards)).toBeNull();
    expect(matchImportedCreditCardId("현대카드 4111-1111-1111-1111", linkedCards)).toBeNull();
    expect(matchImportedCreditCardId(account, [...linkedCards, { id: "duplicate", name: "다른 카드", importAccounts: [account] }])).toBeNull();
  });
});

describe("credit card linking input", () => {
  const creditCardId = "11111111-1111-4111-8111-111111111111";

  it("accepts observed masked identities and rejects plaintext numbers or name-only accounts", () => {
    expect(creditCardImportLinkSchema.safeParse({ account: "현대카드 8***-****-****-333*", creditCardId }).success).toBe(true);
    for (const account of ["현대카드", "현대카드 4111-1111-1111-1111", "현대카드 ****-****-****-****", "신한카드 8***-****-****-333*"]) {
      expect(creditCardImportLinkSchema.safeParse({ account, creditCardId }).success).toBe(false);
    }
  });

  it("preserves omitted targets, allows nonnegative integer targets, and keeps aliases out of ordinary writes", () => {
    const card = { name: "카드", statementClosingDay: 14, paymentDay: 25 };
    expect(creditCardSchema.parse(card)).not.toHaveProperty("monthlyTargetAmount");
    expect(creditCardSchema.parse({ ...card, monthlyTargetAmount: 0 })).toHaveProperty("monthlyTargetAmount", 0);
    expect(creditCardSchema.parse({ ...card, monthlyTargetAmount: null })).toHaveProperty("monthlyTargetAmount", null);
    expect(creditCardSchema.parse({ ...card, importAccounts: ["injected"] })).not.toHaveProperty("importAccounts");
    for (const monthlyTargetAmount of [-1, 0.5, 2_147_483_648]) {
      expect(creditCardSchema.safeParse({ ...card, monthlyTargetAmount }).success).toBe(false);
    }
  });

  it("requires a credit-card payment method for explicit bulk assignment or removal", () => {
    for (const value of [creditCardId, null]) {
      expect(ledgerBulkUpdateSchema.safeParse({ ids: ["entry"], patch: { creditCardId: value } }).success).toBe(false);
      expect(ledgerBulkUpdateSchema.safeParse({ ids: ["entry"], patch: { paymentMethod: "credit-card", creditCardId: value } }).success).toBe(true);
    }
    expect(ledgerBulkUpdateSchema.parse({ ids: ["entry"], patch: { category: "개인 생활비" } }).patch).not.toHaveProperty("creditCardId");
    expect(ledgerBulkUpdateSchema.safeParse({ ids: ["entry"], patch: { creditCardId: undefined } }).success).toBe(false);
  });
});
