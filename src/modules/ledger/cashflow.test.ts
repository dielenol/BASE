import { describe, expect, it } from "vitest";

import {
  CASHFLOW_EXCLUSION_RETENTION_DAYS,
  applyCashflowExclusionChange,
  buildCashflowCalendarDays,
  buildCashflowProjection,
  buildCardStatements,
  buildCashflowTableLines,
  getCardPaymentDate,
  getCardPaymentGroupInclusion,
  getCardStatementPeriod,
  getCashflowExclusionChange,
  getLedgerCashflowSourceId,
  isCashflowExclusionKey,
  isCashflowExclusionRetained,
  normalizeCashflowExclusions,
  type AvailableItem,
  type CashflowCardPaymentGroupLine,
} from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE, type CreditCard, type LedgerEntry } from "@/modules/ledger/domain";

const cardA: CreditCard = { id: "11111111-1111-4111-8111-111111111111", name: "가 카드", statementClosingDay: 31, paymentDay: 14 };
const cardB: CreditCard = { id: "22222222-2222-4222-8222-222222222222", name: "나 카드", statementClosingDay: 31, paymentDay: 14 };

/** A synced approval; July charges of these cards are withdrawn on 2026-08-14. */
function cardCharge(id: string, date: string, amount: number, patch: Partial<LedgerEntry> = {}): LedgerEntry {
  return {
    id, title: `사용 ${id}`, amount, kind: "expense", cadence: "variable", category: "개인 생활비", date,
    repeat: "none", account: cardA.name, settled: true, paymentMethod: "credit-card", creditCardId: cardA.id,
    aggregationStatus: "included", source: "hyundai-card", ...patch,
  };
}

function august(entries: LedgerEntry[], excludedSourceIds?: string[], items: AvailableItem[] = []) {
  return buildCashflowProjection({
    state: { ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [cardA, cardB], entries },
    items, startDate: "2026-08-01", endDate: "2026-08-31",
    ...(excludedSourceIds ? { excludedSourceIds } : {}),
  });
}

const loanEntry = (patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: "loan", title: "대출 상환", amount: 100_000, kind: "expense", cadence: "fixed",
  category: "대출", date: "2026-10-03", occurrenceDay: 3, repeat: "monthly",
  account: "은행", paymentMethod: "bank-account", settled: false,
  loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 100_000,
    annualInterestRate: 0, totalPaymentMonths: 1, monthlyPaymentAmount: 100_000 },
  ...patch,
});

describe("ledger cashflow", () => {
  it("keeps cash available through the holiday and settles the final installment on October 6", () => {
    const entry = loanEntry({ endDate: "2026-10-03" });
    const state = { ...EMPTY_LEDGER_STATE, cashReserve: 150_000, entries: [entry] };
    const beforePayment = buildCashflowProjection({ state, items: [], startDate: "2026-10-01", endDate: "2026-10-05" });
    expect(beforePayment.rows).toEqual([]);
    expect(beforePayment.summary.finalAvailableBalance).toBe(150_000);

    const projection = buildCashflowProjection({ state, items: [], startDate: "2026-10-01", endDate: "2026-11-30" });
    expect(projection.rows).toHaveLength(1);
    expect(projection.rows[0]).toMatchObject({ date: "2026-10-06", contractualDate: "2026-10-03",
      cashImpact: -100_000, runningCashBalance: 50_000, runningAvailableBalance: 50_000 });
    const days = buildCashflowCalendarDays(projection.rows, "2026-10-03", "2026-10-06", 150_000, 0, "2026-10-03")
      .filter((day) => !day.isPadding);
    expect(days.map((day) => [day.date, day.cashBalance, day.availableBalance])).toEqual([
      ["2026-10-03", 150_000, 150_000], ["2026-10-04", 150_000, 150_000],
      ["2026-10-05", 150_000, 150_000], ["2026-10-06", 50_000, 50_000],
    ]);
    expect(projection.summary).toMatchObject({ cashExpense: 100_000, minimumCashDate: "2026-10-06", finalAvailableBalance: 50_000 });
  });

  it("charges a February month-end installment only in March, including a March-only horizon", () => {
    const entry = loanEntry({ date: "2026-02-28", occurrenceDay: 28, endDate: "2026-02-28" });
    const state = { ...EMPTY_LEDGER_STATE, cashReserve: 150_000, entries: [entry] };
    const february = buildCashflowProjection({ state, items: [], startDate: "2026-02-01", endDate: "2026-02-28" });
    expect(february.rows).toEqual([]);
    expect(february.summary).toMatchObject({ cashExpense: 0, finalAvailableBalance: 150_000 });
    for (const startDate of ["2026-02-01", "2026-03-01"]) {
      const projection = buildCashflowProjection({ state, items: [], startDate, endDate: "2026-03-31" });
      expect(projection.rows).toHaveLength(1);
      expect(projection.rows[0]).toMatchObject({ date: "2026-03-03", contractualDate: "2026-02-28", amount: 100_000 });
      expect(projection.summary).toMatchObject({ cashExpense: 100_000, finalCashBalance: 50_000,
        finalAvailableBalance: 50_000, minimumCashDate: "2026-03-03" });
    }
  });

  it("preserves a linked actual withdrawal's date and amount and never charges the shifted forecast twice", () => {
    const entry = loanEntry();
    const actual: LedgerEntry = { ...entry, id: "actual", title: "실제 출금", date: "2026-10-07", amount: 100_123,
      repeat: "none", cadence: "variable", loan: null, settled: true, recurringDecision: "matched",
      recurringEntryId: entry.id, recurringOccurrenceDate: "2026-10-03" };
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 150_000, entries: [entry, actual] }, items: [],
      startDate: "2026-10-01", endDate: "2026-10-31", includeVariableEntries: false,
    });
    expect(projection.rows).toHaveLength(1);
    expect(projection.rows[0]).toMatchObject({ id: "ledger-actual-2026-10-07", date: "2026-10-07", amount: 100_123,
      contractualDate: "2026-10-03", scheduledDate: "2026-10-06", runningAvailableBalance: 49_877 });
    expect(projection.summary).toMatchObject({ cashExpense: 100_123, finalCashBalance: 49_877 });
  });

  it("applies recurring amounts after their inclusive date without changing manual plans or source entries", () => {
    const entry: LedgerEntry = {
      id: "fixed", title: "고정 지출", amount: 100, kind: "expense", cadence: "fixed",
      category: "개인 고정지출", date: "2026-07-15", repeat: "daily", account: "현금", settled: false,
    };
    const before = structuredClone(entry);
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, entries: [entry], cashReserve: 1_000 },
      items: [{ id: entry.id, name: "별도 수동 계획", date: "2026-07-17", amount: 100,
        kind: "expense", paymentMethod: "cash" }],
      startDate: "2026-07-15", endDate: "2026-07-18",
      recurringOverrides: [
        { entryId: entry.id, amount: 50, effectiveDate: "2026-07-16" },
        { entryId: entry.id, amount: 0, effectiveDate: "2026-07-17" },
      ],
    });
    expect(projection.rows.filter((row) => row.source === "ledger").map((row) => row.amount)).toEqual([100, 50, 0, 0]);
    expect(projection.rows.find((row) => row.source === "manual")?.amount).toBe(100);
    expect(entry).toEqual(before);
  });

  it.each([-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2_147_483_648])("ignores invalid override amount %s", (amount) => {
    const entry: LedgerEntry = { id: "fixed", title: "고정 지출", amount: 100,
      kind: "expense", cadence: "fixed", category: "개인 고정지출", date: "2026-07-15",
      repeat: "monthly", account: "현금", settled: false };
    const args = { state: { ...EMPTY_LEDGER_STATE, entries: [entry] }, items: [],
      startDate: "2026-07-14", endDate: "2026-08-13" };
    expect(buildCashflowProjection({ ...args,
      recurringOverrides: [{ entryId: entry.id, amount, effectiveDate: "2026-07-14" }] }))
      .toEqual(buildCashflowProjection(args));
  });

  it("reduces available cash on card use and held cash on the card payment date", () => {
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 50_000 },
      items: [
        { id: "income", date: "2026-07-14", name: "입금", amount: 100_000, kind: "income", paymentMethod: "bank-account" },
        { id: "cash", date: "2026-07-15", name: "현금 지출", amount: 20_000, kind: "expense", paymentMethod: "cash" },
        { id: "card", date: "2026-07-16", name: "카드 지출", amount: 30_000, kind: "expense", paymentMethod: "credit-card", cardPaymentDay: 14 },
      ],
      startDate: "2026-07-14",
      endDate: "2026-08-14",
      includeLedger: false,
    });

    expect(projection.rows.map((row) => ({
      id: row.id,
      date: row.date,
      cash: row.runningCashBalance,
      available: row.runningAvailableBalance,
    }))).toEqual([
      { id: "income", date: "2026-07-14", cash: 150_000, available: 150_000 },
      { id: "cash", date: "2026-07-15", cash: 130_000, available: 130_000 },
      { id: "card-charge", date: "2026-07-16", cash: 130_000, available: 100_000 },
      { id: "card-payment", date: "2026-08-14", cash: 100_000, available: 100_000 },
    ]);
    expect(projection.summary).toMatchObject({
      finalCashBalance: 100_000,
      finalAvailableBalance: 100_000,
      cardExpense: 30_000,
      cardPayment: 30_000,
      minimumCashBalance: 50_000,
      minimumCashDate: null,
    });
  });

  it("brings card charges from before the horizon into opening obligations", () => {
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 100_000 },
      items: [
        { id: "card", date: "2026-07-13", name: "카드 지출", amount: 10_000, kind: "expense", paymentMethod: "credit-card", cardPaymentDay: 14 },
      ],
      startDate: "2026-07-14",
      endDate: "2026-07-15",
      includeLedger: false,
    });
    const days = buildCashflowCalendarDays(
      projection.rows,
      projection.startDate,
      projection.endDate,
      100_000,
      projection.openingCardOutstanding,
      "2026-07-14",
    ).filter((day) => !day.isPadding);

    expect(projection.openingCardOutstanding).toBe(10_000);
    expect(projection.rows).toHaveLength(1);
    expect(projection.rows[0]).toMatchObject({
      eventType: "card-payment",
      date: "2026-07-14",
      runningCashBalance: 90_000,
      runningAvailableBalance: 90_000,
    });
    expect(days).toMatchObject([
      { date: "2026-07-14", cashBalance: 90_000, availableBalance: 90_000, rowCount: 1, isToday: true },
      { date: "2026-07-15", cashBalance: 90_000, availableBalance: 90_000, rowCount: 0 },
    ]);
  });

  it("looks back to the previous recurring card occurrence when its payment is upcoming", () => {
    const projection = buildCashflowProjection({
      state: {
        ...EMPTY_LEDGER_STATE,
        cashReserve: 100_000,
        entries: [{
          id: "fixed-card",
          title: "월 구독",
          amount: 12_000,
          kind: "expense",
          cadence: "fixed",
          category: "개인 고정지출",
          date: "2026-01-13",
          repeat: "monthly",
          occurrenceDay: 13,
          account: "신용카드",
          settled: false,
          paymentMethod: "credit-card",
          cardPaymentDay: 14,
          aggregationStatus: "included",
        }],
      },
      items: [],
      startDate: "2026-07-14",
      endDate: "2026-07-15",
    });

    expect(projection.openingCardOutstanding).toBe(12_000);
    expect(projection.rows).toHaveLength(1);
    expect(projection.rows[0]).toMatchObject({
      id: "ledger-fixed-card-2026-07-13-payment",
      date: "2026-07-14",
      eventType: "card-payment",
      runningCashBalance: 88_000,
    });
  });

  it("moves same-day card use to the next cycle and clamps month-end payment days", () => {
    expect(getCardPaymentDate("2026-07-14", 14)).toBe("2026-08-14");
    expect(getCardPaymentDate("2026-02-01", 31)).toBe("2026-02-28");
    expect(getCardPaymentDate("2026-02-28", 31)).toBe("2026-03-31");
  });

  it("uses the registered card closing day to choose the payment cycle", () => {
    expect(getCardPaymentDate("2026-07-10", 14, 31)).toBe("2026-08-14");
    expect(getCardPaymentDate("2026-07-31", 14, 31)).toBe("2026-08-14");
    expect(getCardPaymentDate("2026-08-01", 14, 31)).toBe("2026-09-14");
    expect(getCardPaymentDate("2026-07-05", 25, 10)).toBe("2026-07-25");
    expect(getCardPaymentDate("2026-07-11", 25, 10)).toBe("2026-08-25");
    expect(getCardPaymentDate("2026-07-20", 14, 25)).toBe("2026-08-14");
    expect(getCardPaymentDate("2026-07-26", 14, 25)).toBe("2026-09-14");
    expect(getCardPaymentDate("2026-07-10", 10, 10)).toBe("2026-08-10");
    expect(getCardPaymentDate("2026-02-28", 31, 31)).toBe("2026-03-31");
  });

  it("resolves a linked card schedule for ledger and manual items", () => {
    const creditCard = {
      id: "45e8dc35-433c-496a-88ef-2ae629ae15c1",
      name: "생활비 카드",
      statementClosingDay: 25,
      paymentDay: 14,
    };
    const projection = buildCashflowProjection({
      state: {
        ...EMPTY_LEDGER_STATE,
        cashReserve: 100_000,
        creditCards: [creditCard],
        entries: [{
          id: "fixed-card",
          title: "월 구독",
          amount: 12_000,
          kind: "expense",
          cadence: "fixed",
          category: "개인 고정지출",
          date: "2026-07-26",
          repeat: "monthly",
          occurrenceDay: 26,
          account: "생활비 카드",
          settled: false,
          paymentMethod: "credit-card",
          creditCardId: creditCard.id,
          aggregationStatus: "included",
        }],
      },
      items: [{
        id: "manual-card",
        date: "2026-07-20",
        name: "수동 카드 지출",
        amount: 8_000,
        kind: "expense",
        paymentMethod: "credit-card",
        creditCardId: creditCard.id,
      }],
      startDate: "2026-07-20",
      endDate: "2026-09-14",
    });

    expect(projection.rows.filter((row) => row.eventType === "card-payment").map((row) => ({
      sourceId: row.sourceId,
      date: row.date,
      cardName: row.creditCardName,
      closingDay: row.cardStatementClosingDay,
    }))).toEqual([
      {
        sourceId: "manual-card",
        date: "2026-08-14",
        cardName: "생활비 카드",
        closingDay: 25,
      },
      {
        sourceId: "ledger-fixed-card-2026-07-26",
        date: "2026-09-14",
        cardName: "생활비 카드",
        closingDay: 25,
      },
    ]);
  });

  it("uses one projection for ledger and manual cash items inside the requested horizon", () => {
    const projection = buildCashflowProjection({
      state: {
        ...EMPTY_LEDGER_STATE,
        cashReserve: 100_000,
        entries: [{
          id: "ledger-expense",
          title: "원장 지출",
          amount: 20_000,
          kind: "expense",
          cadence: "variable",
          category: "공용 생활비",
          date: "2026-08-10",
          repeat: "none",
          account: "현금",
          settled: false,
          paymentMethod: "cash",
          aggregationStatus: "included",
        }],
      },
      items: [
        { id: "inside", date: "2026-08-12", name: "기간 내 수입", amount: 50_000, kind: "income", paymentMethod: "bank-account" },
        { id: "outside", date: "2026-09-01", name: "기간 밖 지출", amount: 90_000, kind: "expense", paymentMethod: "cash" },
      ],
      startDate: "2026-08-05",
      endDate: "2026-08-31",
    });

    expect(projection.rows.map((row) => row.id)).toEqual([
      "ledger-ledger-expense-2026-08-10",
      "inside",
    ]);
    expect(projection.summary.finalCashBalance).toBe(130_000);
    expect(projection.summary.finalAvailableBalance).toBe(130_000);
  });
});

describe("ledger cashflow exclusions", () => {
  const keyOf = (id: string, date: string) => getLedgerCashflowSourceId(id, date);

  it("drops an excluded charge from the opening obligation and its payment without changing the ledger", () => {
    const entries = [cardCharge("a", "2026-07-05", 10_000), cardCharge("b", "2026-07-06", 20_000)];
    const before = structuredClone(entries);
    const full = august(entries);
    const partial = august(entries, [keyOf("a", "2026-07-05")]);

    expect(full.openingCardOutstanding).toBe(30_000);
    expect(full.excludedRows).toEqual([]);
    expect(full.summary).toMatchObject({ cardPayment: 30_000, finalCashBalance: 70_000, finalAvailableBalance: 70_000 });
    expect(partial.openingCardOutstanding).toBe(20_000);
    expect(partial.rows.map((row) => row.id)).toEqual(["ledger-b-2026-07-06-payment"]);
    expect(partial.rows[0]).toMatchObject({ runningCashBalance: 80_000, runningAvailableBalance: 80_000 });
    expect(partial.excludedRows).toMatchObject([{
      id: "ledger-a-2026-07-05-payment", sourceId: "ledger-a-2026-07-05", eventType: "card-payment", date: "2026-08-14", amount: 10_000,
    }]);
    expect(partial.summary).toMatchObject({ cardPayment: 20_000, finalCashBalance: 80_000, finalAvailableBalance: 80_000 });
    expect(entries).toEqual(before);
  });

  it("uses the saved exclusions of a ledger state unless a caller passes its own", () => {
    const entries = [cardCharge("a", "2026-07-05", 10_000)];
    const state = { ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [cardA], entries, cashflowExclusions: [keyOf("a", "2026-07-05")] };
    const range = { state, items: [], startDate: "2026-08-01", endDate: "2026-08-31" };

    expect(buildCashflowProjection(range).summary.finalCashBalance).toBe(100_000);
    expect(buildCashflowProjection({ ...range, excludedSourceIds: [] }).summary.finalCashBalance).toBe(90_000);
  });

  it("excludes one occurrence of a recurring item and keeps the other months", () => {
    const rent: LedgerEntry = {
      id: "rent", title: "월세", amount: 500_000, kind: "expense", cadence: "fixed", category: "공용 고정지출",
      date: "2026-01-10", repeat: "monthly", occurrenceDay: 10, account: "계좌", settled: false,
      paymentMethod: "bank-account", aggregationStatus: "included",
    };
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 2_000_000, entries: [rent] }, items: [],
      startDate: "2026-07-01", endDate: "2026-09-30", excludedSourceIds: [keyOf("rent", "2026-08-10")],
    });

    expect(projection.rows.map((row) => row.date)).toEqual(["2026-07-10", "2026-09-10"]);
    expect(projection.excludedRows.map((row) => row.date)).toEqual(["2026-08-10"]);
    expect(projection.summary.finalCashBalance).toBe(1_000_000);
  });

  it("removes both the charge and the payment of an excluded upcoming card charge", () => {
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [cardA], entries: [cardCharge("c", "2026-08-02", 10_000)] },
      items: [], startDate: "2026-08-01", endDate: "2026-09-30", excludedSourceIds: [keyOf("c", "2026-08-02")],
    });

    expect(projection.rows).toEqual([]);
    expect(projection.excludedRows.map((row) => [row.id, row.date])).toEqual([
      ["ledger-c-2026-08-02-charge", "2026-08-02"],
      ["ledger-c-2026-08-02-payment", "2026-09-14"],
    ]);
    expect(projection.summary).toMatchObject({ finalCashBalance: 100_000, finalAvailableBalance: 100_000, cardExpense: 0 });
  });

  it("never excludes a manual plan, even when its id looks like a ledger key", () => {
    const key = keyOf("plan", "2026-08-10");
    const projection = august([], [key], [{ id: key, date: "2026-08-10", name: "수동 계획", amount: 5_000, kind: "expense", paymentMethod: "cash" }]);

    expect(projection.rows.map((row) => row.sourceId)).toEqual([key]);
    expect(projection.excludedRows).toEqual([]);
    expect(projection.summary.finalCashBalance).toBe(95_000);
  });

  it("accepts only bounded ledger occurrence keys", () => {
    expect(isCashflowExclusionKey(keyOf("hyundai-0123abcd", "2026-08-10"))).toBe(true);
    expect(isCashflowExclusionKey(keyOf("loan-prepayment:loan:early", "2026-08-10"))).toBe(true);
    expect(isCashflowExclusionKey("available-plan")).toBe(false);
    expect(isCashflowExclusionKey("ledger--2026-08-10")).toBe(false);
    expect(isCashflowExclusionKey("ledger-a-2026-13-01")).toBe(false);
    expect(isCashflowExclusionKey("ledger-a-9999-99-99")).toBe(false);
    expect(isCashflowExclusionKey(`ledger-${"x".repeat(500)}-2026-08-10`)).toBe(false);
    expect(isCashflowExclusionKey(42)).toBe(false);
    expect(normalizeCashflowExclusions(["ledger-b-2026-08-02", 1, "manual", "ledger-a-2026-08-01", "ledger-b-2026-08-02"]))
      .toEqual(["ledger-a-2026-08-01", "ledger-b-2026-08-02"]);
    expect(normalizeCashflowExclusions({ 0: "ledger-a-2026-08-01" })).toEqual([]);
  });

  it("applies a delta, ignores invalid keys and drops occurrences past the retention window", () => {
    const today = "2026-11-23";
    const cutoff = new Date(Date.UTC(2026, 10, 23 - CASHFLOW_EXCLUSION_RETENTION_DAYS)).toISOString().slice(0, 10);
    const dayBefore = new Date(Date.UTC(2026, 10, 22 - CASHFLOW_EXCLUSION_RETENTION_DAYS)).toISOString().slice(0, 10);
    const current = [keyOf("keep", "2026-11-01"), keyOf("remove", "2026-11-02"), keyOf("stale", dayBefore), "corrupt"];

    expect(applyCashflowExclusionChange(current, {
      add: [keyOf("new", "2026-12-01"), keyOf("keep", "2026-11-01"), keyOf("edge", cutoff), "not-a-key"],
      remove: [keyOf("remove", "2026-11-02"), keyOf("absent", "2026-11-03")],
    }, today)).toEqual([keyOf("edge", cutoff), keyOf("keep", "2026-11-01"), keyOf("new", "2026-12-01")]);
    expect(applyCashflowExclusionChange(current, {}, today)).toEqual([keyOf("keep", "2026-11-01"), keyOf("remove", "2026-11-02")]);
    expect(isCashflowExclusionRetained(keyOf("edge", cutoff), today)).toBe(true);
    expect(isCashflowExclusionRetained(keyOf("stale", dayBefore), today)).toBe(false);
    expect(isCashflowExclusionRetained("corrupt", today)).toBe(false);
  });

  it("lists card charges paid after the horizon so they can be excluded although no row falls inside it", () => {
    // Closing day 31, payment day 14: both November charges are withdrawn on 2026-12-14.
    const entries = [cardCharge("a", "2026-11-20", 10_000), cardCharge("b", "2026-11-21", 20_000), cardCharge("c", "2026-11-25", 5_000)];
    const later: AvailableItem = { id: "later", date: "2026-12-20", name: "기간 뒤 카드 계획", amount: 9_000, kind: "expense", paymentMethod: "credit-card", creditCardId: cardA.id };
    const project = (excludedSourceIds: string[]) => buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [cardA], entries },
      items: [later], startDate: "2026-11-23", endDate: "2026-12-13", excludedSourceIds,
    });
    const full = project([]);
    const partial = project([keyOf("a", "2026-11-20")]);

    expect(full.rows.map((row) => row.id)).toEqual(["ledger-c-2026-11-25-charge"]);
    expect(full.openingCardOutstanding).toBe(30_000);
    expect(full.pendingCardPayments.map((row) => [row.sourceId, row.date, row.amount])).toEqual([
      [keyOf("a", "2026-11-20"), "2026-12-14", 10_000],
      [keyOf("b", "2026-11-21"), "2026-12-14", 20_000],
      [keyOf("c", "2026-11-25"), "2026-12-14", 5_000],
    ]);
    // The unpaid balance on the last day is exactly the payments still to come.
    expect(full.summary).toMatchObject({ finalCashBalance: 100_000, finalCardOutstanding: 35_000, finalAvailableBalance: 65_000 });
    expect(full.excludedPendingCardPayments).toEqual([]);

    expect(partial.openingCardOutstanding).toBe(20_000);
    expect(partial.excludedRows).toEqual([]);
    expect(partial.pendingCardPayments.map((row) => row.sourceId)).toEqual([keyOf("b", "2026-11-21"), keyOf("c", "2026-11-25")]);
    expect(partial.excludedPendingCardPayments).toMatchObject([{ sourceId: keyOf("a", "2026-11-20"), date: "2026-12-14", eventType: "card-payment" }]);
    expect(partial.summary).toMatchObject({ finalCardOutstanding: 25_000, finalAvailableBalance: 75_000 });

    const [statement] = buildCashflowTableLines(partial.pendingCardPayments, partial.excludedPendingCardPayments) as CashflowCardPaymentGroupLine[];
    expect(statement).toMatchObject({
      date: "2026-12-14", includedAmount: 25_000, excludedAmount: 10_000, excludedCount: 1,
      runningCashBalance: null, runningAvailableBalance: null,
    });
    expect(getCardPaymentGroupInclusion(statement)).toBe("indeterminate");
  });

  it("keeps a scheduled occurrence excluded after its real card approval is matched", () => {
    const schedule: LedgerEntry = {
      id: "netflix", title: "넷플릭스", amount: 17_000, kind: "expense", cadence: "fixed", category: "개인 고정지출",
      date: "2026-01-05", repeat: "monthly", occurrenceDay: 5, account: cardA.name, settled: false,
      paymentMethod: "credit-card", creditCardId: cardA.id, aggregationStatus: "included",
    };
    const approval = cardCharge("approval", "2026-12-05", 17_000, { title: "넷플릭스" });
    const scheduledKey = keyOf("netflix", "2026-12-05");
    const project = (entries: LedgerEntry[]) => buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [cardA], entries },
      items: [], startDate: "2026-12-01", endDate: "2026-12-31", excludedSourceIds: [scheduledKey],
    });
    const beforeSync = project([schedule]);
    const afterSync = project([schedule, approval]);

    // The November occurrence is still paid in range; only the December one is held out.
    const decemberCharge = (rows: { occurrenceDate: string }[]) => rows.filter((row) => row.occurrenceDate === "2026-12-05");
    expect(beforeSync.rows.map((row) => row.id)).toEqual(["ledger-netflix-2026-11-05-payment"]);
    expect(beforeSync.excludedRows.map((row) => row.sourceId)).toEqual([scheduledKey]);
    // The approval replaces the scheduled occurrence; the saved key must still hold it out.
    expect(decemberCharge(afterSync.rows)).toEqual([]);
    expect(afterSync.excludedRows).toMatchObject([{
      sourceId: keyOf("approval", "2026-12-05"), eventType: "card-charge",
      exclusionKeys: [keyOf("approval", "2026-12-05"), scheduledKey],
    }]);
    expect(afterSync.summary.finalAvailableBalance).toBe(beforeSync.summary.finalAvailableBalance);
    expect(getCashflowExclusionChange(afterSync.excludedRows, true)).toEqual({
      add: [], remove: [keyOf("approval", "2026-12-05"), scheduledKey],
    });
  });
});

describe("ledger cashflow table lines", () => {
  const unlinked = (id: string, date: string, amount: number) =>
    cardCharge(id, date, amount, { account: "기타카드", creditCardId: null, cardPaymentDay: 14 });
  const entries = [
    cardCharge("a1", "2026-07-05", 10_000), cardCharge("a2", "2026-07-06", 20_000), cardCharge("a3", "2026-07-07", 5_000),
    cardCharge("b1", "2026-07-08", 7_000, { account: cardB.name, creditCardId: cardB.id }),
    unlinked("u1", "2026-07-20", 3_000), unlinked("u2", "2026-07-21", 4_000),
    // Another unregistered card with the same payment day is a different statement.
    cardCharge("u3", "2026-07-22", 2_000, { account: "다른카드", creditCardId: null, cardPaymentDay: 14 }),
  ];
  const manual: AvailableItem = { id: "manual-a", date: "2026-07-09", name: "수동 카드", amount: 1_000, kind: "expense", paymentMethod: "credit-card", creditCardId: cardA.id };
  const groups = (excluded: string[], items = [manual]) => {
    const projection = august(entries, excluded, items);
    return buildCashflowTableLines(projection.rows, projection.excludedRows);
  };
  const a2 = getLedgerCashflowSourceId("a2", "2026-07-06");

  it("collapses each card statement into one line and keeps excluded charges in place", () => {
    const lines = groups([a2]);
    const [groupA, single, groupUnlinked, otherUnlinked] = lines;

    expect(lines.map((line) => line.type)).toEqual(["card-payment-group", "row", "card-payment-group", "row"]);
    expect(groupA).toMatchObject({
      key: `card-payment-group:2026-08-14:card:${cardA.id}`, date: "2026-08-14", creditCardName: "가 카드",
      cardStatementClosingDay: 31, cardPaymentDay: 14,
      includedAmount: 16_000, excludedAmount: 20_000, excludedCount: 1,
      // Closing balance of the statement: 100,000 - 16,000 with 16,000 of other cards still unpaid.
      runningCashBalance: 84_000, runningAvailableBalance: 68_000,
    });
    const statement = groupA as CashflowCardPaymentGroupLine;
    expect(statement.children.map((child) => [child.row.name, child.excluded])).toEqual([
      ["사용 a1", false], ["사용 a2", true], ["사용 a3", false], ["수동 카드", false],
    ]);
    expect(getCardPaymentGroupInclusion(statement)).toBe("indeterminate");
    // The manual plan in the statement is never part of a saved change.
    const ledgerKeys = [getLedgerCashflowSourceId("a1", "2026-07-05"), a2, getLedgerCashflowSourceId("a3", "2026-07-07")];
    const statementRows = statement.children.map((child) => child.row);
    expect(getCashflowExclusionChange(statementRows, false)).toEqual({ add: ledgerKeys, remove: [] });
    expect(getCashflowExclusionChange(statementRows, true)).toEqual({ add: [], remove: ledgerKeys });
    expect(single).toMatchObject({ type: "row", excluded: false, row: { name: "사용 b1", runningCashBalance: 77_000 } });
    expect(groupUnlinked).toMatchObject({
      key: "card-payment-group:2026-08-14:day:14:기타카드", creditCardName: undefined, cardAccount: "기타카드",
      includedAmount: 7_000, excludedCount: 0, runningCashBalance: 70_000, runningAvailableBalance: 68_000,
    });
    expect(getCardPaymentGroupInclusion(groupUnlinked as CashflowCardPaymentGroupLine)).toBe(true);
    expect(otherUnlinked).toMatchObject({ type: "row", row: { name: "사용 u3", cardAccount: "다른카드", runningCashBalance: 68_000 } });
  });

  it("leaves a fully excluded statement without a balance of its own", () => {
    const excluded = [getLedgerCashflowSourceId("u1", "2026-07-20"), getLedgerCashflowSourceId("u2", "2026-07-21")];
    const statement = groups(excluded).find((line) => line.key.endsWith(":기타카드")) as CashflowCardPaymentGroupLine;

    expect(statement).toMatchObject({
      includedAmount: 0, excludedAmount: 7_000, excludedCount: 2, runningCashBalance: null, runningAvailableBalance: null,
    });
    expect(getCardPaymentGroupInclusion(statement)).toBe(false);
  });

  it("offers no exclusion for a statement made only of manual plans", () => {
    const projection = august([], [], [manual, { ...manual, id: "manual-b", name: "수동 카드 2" }]);
    const [statement] = buildCashflowTableLines(projection.rows, projection.excludedRows) as CashflowCardPaymentGroupLine[];

    expect(statement.children).toHaveLength(2);
    expect(getCardPaymentGroupInclusion(statement)).toBeNull();
    expect(getCashflowExclusionChange(statement.children.map((child) => child.row), false)).toEqual({ add: [], remove: [] });
  });
});

describe("ledger cashflow kinds", () => {
  const rent: LedgerEntry = {
    id: "rent", title: "월세", amount: 500_000, kind: "expense", cadence: "fixed", category: "공용 고정지출",
    date: "2026-01-10", repeat: "monthly", occurrenceDay: 10, account: "계좌", settled: false,
    paymentMethod: "bank-account", aggregationStatus: "included",
  };
  const subscription: LedgerEntry = {
    id: "subscription", title: "구독", amount: 9_000, kind: "expense", cadence: "fixed", category: "개인 고정지출",
    date: "2026-01-20", repeat: "monthly", occurrenceDay: 20, account: cardA.name, settled: false,
    paymentMethod: "credit-card", creditCardId: cardA.id, aggregationStatus: "included",
  };
  const loan: LedgerEntry = { ...rent, id: "loan", title: "대출 이자", amount: 70_000, category: "대출", occurrenceDay: 15, date: "2026-01-15" };
  const transfer: LedgerEntry = {
    id: "gift", title: "경조사비", amount: 100_000, kind: "expense", cadence: "variable", category: "경조사/개인선물",
    date: "2026-08-20", repeat: "none", account: "계좌", settled: false, paymentMethod: "bank-account", aggregationStatus: "included",
  };
  const installment = cardCharge("laptop", "2026-07-07", 1_200_000, { installment: { totalAmount: 1_200_000, totalMonths: 12 } });
  const entries = [rent, subscription, loan, transfer, cardCharge("a", "2026-07-05", 10_000), installment];
  const manual: AvailableItem = { id: "plan", date: "2026-08-25", name: "수동 계획", amount: 5_000, kind: "expense", paymentMethod: "cash" };
  const project = (includedLedgerKinds?: ("fixed" | "loan" | "card" | "one-off")[]) => buildCashflowProjection({
    state: { ...EMPTY_LEDGER_STATE, cashReserve: 3_000_000, creditCards: [cardA], entries },
    items: [manual], startDate: "2026-08-01", endDate: "2026-08-31",
    ...(includedLedgerKinds ? { includedLedgerKinds } : {}),
  });
  const kindsOf = (projection: ReturnType<typeof project>) =>
    [...new Set(projection.rows.map((row) => `${row.ledgerKind ?? "manual"}:${row.name}`))].sort();

  it("gives every ledger occurrence exactly one kind", () => {
    expect(kindsOf(project())).toEqual([
      // A subscription charged to a card is a fixed item; an instalment is ordinary card spending.
      "card:사용 a", "card:사용 laptop", "fixed:구독", "fixed:월세", "loan:대출 이자", "manual:수동 계획", "one-off:경조사비",
    ]);
  });

  it("drops only the kinds that are switched off and always keeps manual plans", () => {
    expect(kindsOf(project(["fixed", "loan", "one-off"]))).toEqual([
      "fixed:구독", "fixed:월세", "loan:대출 이자", "manual:수동 계획", "one-off:경조사비",
    ]);
    expect(kindsOf(project(["card"]))).toEqual(["card:사용 a", "card:사용 laptop", "manual:수동 계획"]);
    const none = project([]);
    expect(kindsOf(none)).toEqual(["manual:수동 계획"]);
    expect(none.openingCardOutstanding).toBe(0);
    expect(none.summary.finalCashBalance).toBe(2_995_000);
    // The July charge and the July instalment are unpaid at the start; the August instalment is charged later.
    expect(project(["card"]).openingCardOutstanding).toBe(10_000 + 100_000);
    expect(project(["fixed"]).openingCardOutstanding).toBe(9_000);
  });

  it("keeps the kind of the schedule for a real transaction that was matched to it", () => {
    // The bank statement categorised the loan withdrawal as "기타"; it is still the loan payment.
    const withdrawal: LedgerEntry = {
      ...transfer, id: "withdrawal", title: "은행 출금", category: "기타", date: "2026-08-17", amount: 70_500, settled: true,
      source: "kb-bank", recurringEntryId: loan.id, recurringOccurrenceDate: "2026-08-15", recurringDecision: "matched",
    };
    // A repeating entry may be marked variable; its matched month must not turn into a one-off.
    const utilities: LedgerEntry = { ...rent, id: "utilities", title: "관리비", cadence: "variable", occurrenceDay: 22, date: "2026-01-22" };
    const paidUtilities: LedgerEntry = {
      ...transfer, id: "paid-utilities", title: "관리비 납부", date: "2026-08-22", amount: 91_000, settled: true,
      recurringEntryId: utilities.id, recurringOccurrenceDate: "2026-08-22", recurringDecision: "matched",
    };
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 1_000_000, entries: [loan, withdrawal, utilities, paidUtilities] },
      items: [], startDate: "2026-08-01", endDate: "2026-08-31",
    });

    expect(projection.rows.map((row) => [row.name, row.ledgerKind, row.sourceLabel, row.amount])).toEqual([
      ["은행 출금", "loan", "대출", 70_500],
      ["관리비 납부", "fixed", "고정", 91_000],
    ]);
  });

  it("treats a loan prepayment as a loan payment and card income as a one-off receipt", () => {
    const prepaid: LedgerEntry = {
      ...rent, id: "mortgage", title: "주택대출", category: "기타", amount: 100_000,
      loan: { loanKind: "amortized", principalAmount: 5_000_000, annualInterestRate: 0, monthlyPaymentAmount: 100_000,
        prepayments: [{ id: "early", date: "2026-08-12", principalAmount: 300_000, interestAmount: 0, feeAmount: 0 }] },
    };
    const refund = cardCharge("refund", "2026-08-09", 12_000, { kind: "income", title: "카드 환급" });
    const projection = buildCashflowProjection({
      state: { ...EMPTY_LEDGER_STATE, cashReserve: 1_000_000, creditCards: [cardA], entries: [prepaid, refund] },
      items: [], startDate: "2026-08-01", endDate: "2026-08-31",
    });
    const kindOf = (name: string) => projection.rows.find((row) => row.name === name)?.ledgerKind;

    expect(kindOf("주택대출 중도상환")).toBe("loan");
    expect(kindOf("카드 환급")).toBe("one-off");
    expect(projection.rows.find((row) => row.name === "카드 환급")).toMatchObject({ eventType: "transaction", cashImpact: 12_000 });
  });
});

describe("card statements", () => {
  it("derives the billing period of a statement from the card's closing and payment days", () => {
    // Closes on the 13th, paid on the 25th: the 14th of the previous month to the 13th.
    expect(getCardStatementPeriod("2026-11-25", 25, 13)).toEqual({ startDate: "2026-10-14", endDate: "2026-11-13" });
    expect(getCardStatementPeriod("2026-12-14", 14, 31)).toEqual({ startDate: "2026-11-01", endDate: "2026-11-30" });
    expect(getCardStatementPeriod("2026-12-05", 5, 20)).toEqual({ startDate: "2026-10-21", endDate: "2026-11-20" });
    expect(getCardStatementPeriod("2026-08-10", 10, 10)).toEqual({ startDate: "2026-06-11", endDate: "2026-07-10" });
    expect(getCardStatementPeriod("2026-03-14", 14, 31)).toEqual({ startDate: "2026-02-01", endDate: "2026-02-28" });
    // Not a payment date of this card.
    expect(getCardStatementPeriod("2026-12-15", 14, 31)).toBeNull();
  });

  it("covers every charge that is billed on the statement and nothing else", () => {
    const period = getCardStatementPeriod("2026-11-25", 25, 13)!;
    expect(getCardPaymentDate(period.startDate, 25, 13)).toBe("2026-11-25");
    expect(getCardPaymentDate(period.endDate, 25, 13)).toBe("2026-11-25");
    expect(getCardPaymentDate("2026-10-13", 25, 13)).toBe("2026-10-25");
    expect(getCardPaymentDate("2026-11-14", 25, 13)).toBe("2026-12-25");
  });

  it("lists statements of a single charge too and leaves the period unknown without a closing day", () => {
    const entries = [
      cardCharge("a1", "2026-07-05", 10_000), cardCharge("a2", "2026-07-06", 20_000),
      cardCharge("b1", "2026-07-08", 7_000, { account: cardB.name, creditCardId: cardB.id }),
      cardCharge("u1", "2026-07-20", 3_000, { account: "기타카드", creditCardId: null, cardPaymentDay: 14 }),
    ];
    const projection = august(entries, [getLedgerCashflowSourceId("b1", "2026-07-08")]);
    const statements = buildCardStatements(projection.rows, projection.excludedRows);

    expect(statements.map((statement) => [statement.creditCardName ?? statement.cardAccount, statement.children.length, statement.usagePeriod])).toEqual([
      ["가 카드", 2, { startDate: "2026-07-01", endDate: "2026-07-31" }],
      ["나 카드", 1, { startDate: "2026-07-01", endDate: "2026-07-31" }],
      ["기타카드", 1, null],
    ]);
    expect(statements.map(getCardPaymentGroupInclusion)).toEqual([true, false, true]);
    // The table still shows a single charge as its own row.
    expect(buildCashflowTableLines(projection.rows, projection.excludedRows).map((line) => line.type))
      .toEqual(["card-payment-group", "row", "row"]);
  });
});
