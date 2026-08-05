import { describe, expect, it } from "vitest";

import {
  buildAvailableCashflowRows,
  buildCashflowProjection,
  buildCashflowCalendarDays,
  buildPlannedCashflowRows,
  summarizeCashflow,
} from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE } from "@/modules/ledger/domain";

describe("ledger cashflow", () => {
  it("keeps credit-card expenses in committed balance without reducing cash immediately", () => {
    const rows = buildPlannedCashflowRows(
      buildAvailableCashflowRows([
        { id: "income", date: "2026-07-14", name: "입금", amount: 100_000, kind: "income", paymentMethod: "bank-account" },
        { id: "cash", date: "2026-07-15", name: "현금 지출", amount: 20_000, kind: "expense", paymentMethod: "cash" },
        { id: "card", date: "2026-07-16", name: "카드 지출", amount: 30_000, kind: "expense", paymentMethod: "credit-card" },
      ]),
      50_000,
    );
    expect(rows.map((row) => row.runningCashBalance)).toEqual([150_000, 130_000, 130_000]);
    expect(summarizeCashflow(rows, 50_000)).toMatchObject({
      finalCashBalance: 130_000,
      committedBalance: 100_000,
      cardExpense: 30_000,
    });
  });

  it("builds calendar balances from committed rows", () => {
    const rows = buildPlannedCashflowRows(
      buildAvailableCashflowRows([
        { id: "expense", date: "2026-07-14", name: "예정", amount: 10_000, kind: "expense", paymentMethod: "credit-card" },
      ]),
      100_000,
    );
    const days = buildCashflowCalendarDays(rows, "2026-07-14", "2026-07-15", 100_000, "2026-07-14");
    const actual = days.filter((day) => !day.isPadding);
    expect(actual).toMatchObject([
      { date: "2026-07-14", balance: 90_000, rowCount: 1, isToday: true },
      { date: "2026-07-15", balance: 90_000, rowCount: 0 },
    ]);
  });

  it("uses one projection for ledger and manual items inside the requested horizon", () => {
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
  });
});
