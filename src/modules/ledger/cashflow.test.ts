import { describe, expect, it } from "vitest";

import {
  buildCashflowCalendarDays,
  buildCashflowProjection,
  getCardPaymentDate,
} from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";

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
