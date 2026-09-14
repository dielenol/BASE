import { describe, expect, it } from "vitest";

import { buildCreditCardMonthlySummary, buildImportedCardGroups } from "@/modules/ledger/card-summary";
import type { CreditCard, LedgerEntry } from "@/modules/ledger/domain";

const maskedAccount = "현대카드 9***-****-****-111*";
const otherMaskedAccount = "현대카드 9***-****-****-222*";
const naver: CreditCard = {
  id: "naver", name: "네이버 현대카드", statementClosingDay: 14, paymentDay: 25,
  monthlyTargetAmount: 300_000, importAccounts: [maskedAccount],
};
const other: CreditCard = { id: "other", name: "다른 현대카드", statementClosingDay: 20, paymentDay: 12 };

const expense = (patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "actual", title: "사용 내역", amount: 10_000, kind: "expense", cadence: "variable",
  category: "개인 생활비", date: "2026-09-14", repeat: "none", account: maskedAccount,
  paymentMethod: "credit-card", creditCardId: naver.id, settled: true, aggregationStatus: "included", source: "hyundai-card",
  ...patch,
});
const fixed = (patch: Partial<LedgerEntry> = {}): LedgerEntry => expense({
  id: "fixed", title: "정기 구독", amount: 600, cadence: "fixed", category: "개인 고정지출",
  date: "2026-01-10", repeat: "monthly", occurrenceDay: 10, account: naver.name,
  creditCardId: naver.id, settled: false, source: "manual", ...patch,
});
const summarize = (entries: LedgerEntry[], month = "2026-09", today = "2026-09-14", cards = [naver, other]) =>
  buildCreditCardMonthlySummary({ entries, creditCards: cards }, month, today);
const linkedActual = (patch: Partial<LedgerEntry> = {}) => expense({
  title: "동기화된 구독", amount: 650, date: "2026-09-11", account: "현대카드",
  creditCardId: null,
  recurringDecision: "matched", recurringEntryId: "fixed", recurringOccurrenceDate: "2026-09-10", ...patch,
});

describe("credit card calendar-month summary", () => {
  it("uses the first through the last calendar date and stops actual use at today", () => {
    const entries = ["2026-08-31", "2026-09-01", "2026-09-13", "2026-09-14", "2026-09-15", "2026-10-01"]
      .map((date) => expense({ id: date, date }));
    const result = summarize(entries);
    expect(result).toMatchObject({ monthKey: "2026-09", startDate: "2026-09-01", endDate: "2026-09-30", asOfDate: "2026-09-14" });
    expect(result.cards[0]).toMatchObject({ actualAmount: 30_000, actualCount: 3, targetRemaining: 270_000 });
    expect(result.cards[0].actualEntries.map((entry) => entry.date)).toEqual(["2026-09-14", "2026-09-13", "2026-09-01"]);
    expect(summarize(entries, "2026-08").asOfDate).toBe("2026-08-31");
    expect(summarize(entries, "2026-10").cards[0].actualAmount).toBe(0);
  });

  it.each([
    ["2028-02", "2028-02-29"], ["2027-02", "2027-02-28"], ["2100-02", "2100-02-28"],
    ["2000-02", "2000-02-29"], ["2026-12", "2026-12-31"],
  ])("calculates calendar bounds for %s without a UTC conversion", (month, endDate) => {
    expect(summarize([], month, endDate).endDate).toBe(endDate);
  });

  it.each(["2026-13", "2026-00", "2026-2", "2026-02-01"])("rejects an invalid month key %s", (month) => {
    expect(() => summarize([], month)).toThrow(RangeError);
  });

  it("excludes forecasts, review/excluded records, income, loans, bank payments and unsettled imports", () => {
    const entries = [
      expense({ id: "included", aggregationStatus: undefined, paymentMethod: undefined }),
      expense({ id: "confirmed-fixed", cadence: "fixed", amount: 5_000 }),
      expense({ id: "review", aggregationStatus: "review" }),
      expense({ id: "excluded", aggregationStatus: "excluded" }),
      expense({ id: "income", kind: "income" }),
      expense({ id: "unsettled", settled: false }),
      expense({ id: "bank", paymentMethod: "bank-account" }),
      expense({ id: "future", date: "2026-09-15" }),
      expense({ id: "loan", loan: { principalAmount: 100_000, annualInterestRate: 1, monthlyPaymentAmount: 10_000 } }),
      fixed({ id: "forecast", settled: true }),
    ];
    const result = summarize(entries);
    expect(result.cards[0]).toMatchObject({ actualAmount: 15_000, actualCount: 2, fixedAmount: 600, remainingFixedAmount: 600 });
    expect(result.cards[0].actualEntries.map((entry) => entry.id).sort()).toEqual(["confirmed-fixed", "included"]);
  });

  it("counts an installment's original approval total once, without later synthetic installments", () => {
    const entries = [
      expense({ id: "this-month", amount: 40_000, installment: { totalAmount: 120_000, totalMonths: 3 } }),
      expense({ id: "previous-month", date: "2026-08-14", installment: { totalAmount: 90_000, totalMonths: 3 } }),
    ];
    expect(summarize(entries).cards[0]).toMatchObject({
      actualAmount: 120_000, actualCount: 1, fixedAmount: 0,
      actualEntries: [{ id: "this-month", amount: 120_000, date: "2026-09-14", installment: { totalAmount: 120_000 } }],
    });
    expect(entries[0].amount).toBe(40_000);
  });

  it("uses saved card IDs and exact names, honors explicit cards and leaves invalid IDs unlinked", () => {
    const entries = [
      expense({ id: "saved-link" }),
      expense({ id: "exact-name", account: other.name, creditCardId: null }),
      expense({ id: "explicit-other", creditCardId: other.id }),
      expense({ id: "missing-card", creditCardId: "deleted-card", account: naver.name }),
      expense({ id: "explicit-day", account: naver.name, creditCardId: null, cardPaymentDay: 19 }),
    ];
    const result = summarize(entries, "2026-09", "2026-09-14", [other, naver]);
    expect(result.cards.map(({ card }) => card?.id)).toEqual([other.id, naver.id]);
    expect(result.cards[0]).toMatchObject({ actualAmount: 20_000, targetAmount: null, targetRemaining: null });
    expect(result.cards[1]).toMatchObject({ actualAmount: 10_000, targetAmount: 300_000, targetRemaining: 290_000 });
    expect(result.unlinked).toMatchObject({ card: null, actualAmount: 20_000, actualCount: 2, targetRemaining: null });
    expect(result.cards[1].actualEntries[0].creditCardId).toBe(naver.id);
  });

  it("does not infer a card from a masked account or duplicate card names", () => {
    const ambiguousOther = { ...other, name: naver.name, importAccounts: [maskedAccount] };
    const result = summarize([expense({ creditCardId: null }), expense({ id: "exact-name", account: naver.name, creditCardId: null })], "2026-09", "2026-09-14", [naver, ambiguousOther]);
    expect(result.cards.every((card) => card.actualAmount === 0)).toBe(true);
    expect(result.unlinked.actualAmount).toBe(20_000);
    expect(summarize([expense({ creditCardId: null })]).unlinked.actualAmount).toBe(10_000);
  });

  it("caps the remaining usage goal at zero, including a configured zero goal", () => {
    expect(summarize([expense({ amount: 350_000 })]).cards[0]).toMatchObject({ targetAmount: 300_000, targetRemaining: 0 });
    expect(summarize([], "2026-09", "2026-09-14", [{ ...naver, monthlyTargetAmount: 0 }]).cards[0])
      .toMatchObject({ targetAmount: 0, targetRemaining: 0 });
  });

  it("expands monthly and daily commitments within their start and end dates", () => {
    const entries = [
      fixed({ id: "month-end", date: "2026-01-31", occurrenceDay: 31, amount: 1_000 }),
      fixed({ id: "daily", date: "2026-02-27", repeat: "daily", endDate: "2026-03-02", amount: 100 }),
      fixed({ id: "ended", occurrenceDay: 28, endDate: "2026-02-26" }),
      fixed({ id: "not-started", date: "2026-02-20", occurrenceDay: 10 }),
      fixed({ id: "income", kind: "income" }),
      fixed({ id: "review", aggregationStatus: "review" }),
      fixed({ id: "excluded", aggregationStatus: "excluded" }),
      fixed({ id: "bank", paymentMethod: "bank-account" }),
      fixed({ id: "variable", cadence: "variable" }),
      fixed({ id: "one-off", repeat: "none" }),
      fixed({ id: "loan", loan: { principalAmount: 100_000, annualInterestRate: 1, monthlyPaymentAmount: 600 } }),
    ];
    const result = summarize(entries, "2026-02", "2026-02-28");
    expect(result.cards[0]).toMatchObject({ fixedAmount: 1_200, remainingFixedAmount: 1_200, actualAmount: 0 });
    expect(result.cards[0].fixedEntries.map((entry) => entry.id).sort()).toEqual(["daily", "month-end"]);
    expect(result.cards[0].fixedEntries).toHaveLength(2);
  });

  it("keeps unlinked recurring commitments separate from registered cards", () => {
    const result = summarize([
      fixed({ id: "generic", creditCardId: null, account: "현대카드" }),
      fixed({ id: "deleted", creditCardId: "deleted-card" }),
    ]);
    expect(result.unlinked).toMatchObject({ fixedAmount: 1_200, remainingFixedAmount: 1_200 });
    expect(result.cards.every((card) => card.fixedAmount === 0)).toBe(true);
  });

  it("counts a uniquely matched actual once, inherits its card, and keeps future monthly commitments", () => {
    const entries = [fixed(), expense({ title: "정기 구독", date: "2026-09-10", amount: 600, account: "현대카드", creditCardId: null })];
    const result = summarize(entries);
    expect(result.cards[0]).toMatchObject({ fixedAmount: 600, remainingFixedAmount: 0, actualAmount: 600, actualCount: 1 });
    expect(result.cards[0].actualEntries[0]).toMatchObject({ id: "actual", creditCardId: naver.id, repeat: "none" });
    expect(result.unlinked.actualAmount).toBe(0);
    expect(summarize(entries, "2026-10").cards[0]).toMatchObject({ fixedAmount: 600, remainingFixedAmount: 600, actualAmount: 0 });
  });

  it("uses the confirmed actual amount while retaining the scheduled commitment amount", () => {
    const result = summarize([fixed(), linkedActual()]);
    expect(result.cards[0]).toMatchObject({ fixedAmount: 600, remainingFixedAmount: 0, actualAmount: 650, actualCount: 1 });
  });

  it("reconciles across the calendar boundary without moving the original approval month", () => {
    const entries = [
      fixed({ date: "2026-09-01", occurrenceDay: 1 }),
      linkedActual({ date: "2026-08-31", recurringOccurrenceDate: "2026-09-01" }),
    ];
    expect(summarize(entries).cards[0]).toMatchObject({ fixedAmount: 600, remainingFixedAmount: 0, actualAmount: 0 });
    expect(summarize(entries, "2026-08").cards[0]).toMatchObject({ fixedAmount: 0, remainingFixedAmount: 0, actualAmount: 650 });
  });

  it("does not let future linked approvals remove a commitment before today reaches them", () => {
    const entries = [
      fixed({ occurrenceDay: 30 }),
      linkedActual({ date: "2026-10-01", recurringOccurrenceDate: "2026-09-30" }),
    ];
    expect(summarize(entries, "2026-09", "2026-09-30").cards[0])
      .toMatchObject({ fixedAmount: 600, remainingFixedAmount: 600, actualAmount: 0 });
    expect(summarize(entries, "2026-09", "2026-10-01").cards[0])
      .toMatchObject({ fixedAmount: 600, remainingFixedAmount: 0, actualAmount: 0 });
    expect(summarize(entries, "2026-10", "2026-10-01").cards[0].actualAmount).toBe(650);
  });

  it("keeps a commitment unconfirmed for an unsettled imported record", () => {
    const result = summarize([fixed(), linkedActual({ settled: false })]);
    expect(result.cards[0]).toMatchObject({ fixedAmount: 600, remainingFixedAmount: 600, actualAmount: 0 });
  });

  it("preserves explicit conflicting cards instead of merging their transactions", () => {
    const result = summarize([fixed(), linkedActual({ creditCardId: other.id })]);
    expect(result.cards[0]).toMatchObject({ fixedAmount: 600, remainingFixedAmount: 600, actualAmount: 0 });
    expect(result.cards[1]).toMatchObject({ actualAmount: 650, actualCount: 1 });
  });

  it("does not guess between identical commitments on two cards", () => {
    const result = summarize([
      fixed(), fixed({ id: "other-fixed", creditCardId: other.id, account: other.name }),
      expense({ title: "정기 구독", date: "2026-09-10", amount: 600, account: "현대카드", creditCardId: null }),
    ]);
    expect(result.cards.map((card) => card.remainingFixedAmount)).toEqual([600, 600]);
    expect(result.unlinked.actualAmount).toBe(600);
  });

  it("honors a separate recurring decision and an explicit payment-day override", () => {
    const separate = summarize([fixed(), linkedActual({ recurringDecision: "separate" })]);
    expect(separate.cards[0]).toMatchObject({ remainingFixedAmount: 600, actualAmount: 0 });
    expect(separate.unlinked.actualAmount).toBe(650);
    const override = summarize([fixed(), linkedActual({ cardPaymentDay: 19 })]);
    expect(override.cards[0]).toMatchObject({ remainingFixedAmount: 0, actualAmount: 0 });
    expect(override.unlinked.actualAmount).toBe(650);
  });

  it("subtracts only the matched daily occurrence from the remaining monthly commitment", () => {
    const result = summarize([
      fixed({ date: "2026-09-01", repeat: "daily", endDate: "2026-09-03", amount: 100 }),
      expense({ title: "정기 구독", date: "2026-09-02", amount: 100 }),
    ]);
    expect(result.cards[0]).toMatchObject({ fixedAmount: 300, remainingFixedAmount: 200, actualAmount: 100 });
    expect(result.cards[0].fixedEntries).toHaveLength(1);
  });

  it("does not mutate original approvals, fixed entries, cards or their ordering", () => {
    const state = { entries: [fixed(), linkedActual()], creditCards: [other, naver] };
    const before = structuredClone(state);
    buildCreditCardMonthlySummary(state, "2026-09", "2026-09-14");
    expect(state).toEqual(before);
  });
});

describe("Hyundai statement card groups", () => {
  it("groups exact masked accounts using only saved mappings and reports explicit conflicts", () => {
    const groups = buildImportedCardGroups([
      expense({ id: "matching", creditCardId: naver.id }),
      expense({ id: "conflicting", creditCardId: other.id }),
      expense({ id: "deleted", creditCardId: "deleted-card" }),
      expense({ id: "unlinked", date: "2026-09-15" }),
      expense({ id: "unmapped-explicit", account: otherMaskedAccount, creditCardId: naver.id }),
    ], [naver, other]);
    expect(groups).toEqual([
      { account: maskedAccount, count: 4, lastDate: "2026-09-15", creditCardId: naver.id, conflictingCount: 2 },
      { account: otherMaskedAccount, count: 1, lastDate: "2026-09-14", creditCardId: null, conflictingCount: 0 },
    ]);
  });

  it("ignores unmasked numbers, generic card names, malformed identifiers and other sources", () => {
    expect(buildImportedCardGroups([
      expense({ account: "현대카드 1234-1234-1234-1234" }),
      expense({ account: "현대카드 ****-****-****-****" }),
      expense({ account: "현대카드 860*" }),
      expense({ account: naver.name }),
      expense({ source: "kb-bank" }),
      expense({ source: "manual" }),
    ], [{ ...naver, importAccounts: [] }, other])).toEqual([]);
  });

  it("reports individual payment-day and payment-method overrides as preserved settings", () => {
    expect(buildImportedCardGroups([
      expense(),
      expense({ id: "custom-day", creditCardId: null, cardPaymentDay: 19 }),
      expense({ id: "bank", creditCardId: null, paymentMethod: "bank-account" }),
    ], [naver])).toEqual([
      { account: maskedAccount, count: 3, lastDate: "2026-09-14", creditCardId: naver.id, conflictingCount: 2 },
    ]);
  });

  it("leaves duplicate saved mappings unresolved and has a deterministic tie order", () => {
    const entries = [expense({ account: otherMaskedAccount }), expense()];
    const cards = [naver, { ...other, importAccounts: [maskedAccount] }];
    const first = buildImportedCardGroups(entries, cards);
    expect(first.find((group) => group.account === maskedAccount)?.creditCardId).toBeNull();
    expect(buildImportedCardGroups([...entries].reverse(), cards)).toEqual(first);
  });

  it("retains a saved mapping after its last imported approval is removed", () => {
    const cards = [naver, { ...other, importAccounts: [otherMaskedAccount, "현대카드 1234-1234-1234-1234"] }];
    expect(buildImportedCardGroups([], cards)).toEqual([
      { account: maskedAccount, count: 0, lastDate: "", creditCardId: naver.id, conflictingCount: 0 },
      { account: otherMaskedAccount, count: 0, lastDate: "", creditCardId: other.id, conflictingCount: 0 },
    ]);
    expect(buildImportedCardGroups([expense({ account: otherMaskedAccount, creditCardId: other.id })], cards))
      .toEqual([
        { account: otherMaskedAccount, count: 1, lastDate: "2026-09-14", creditCardId: other.id, conflictingCount: 0 },
        { account: maskedAccount, count: 0, lastDate: "", creditCardId: naver.id, conflictingCount: 0 },
      ]);
  });
});
