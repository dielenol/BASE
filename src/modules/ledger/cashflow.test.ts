import { describe, expect, it } from "vitest";

import {
  buildCashflowCalendarDays,
  buildCashflowProjection,
  getCardPaymentDate,
} from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE } from "@/modules/ledger/domain";

describe("ledger cashflow", () => {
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
