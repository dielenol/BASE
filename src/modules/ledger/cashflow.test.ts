import { describe, expect, it } from "vitest";

import {
  buildAvailableCashflowRows,
  buildCashflowCalendarDays,
  buildPlannedCashflowRows,
  summarizeCashflow,
} from "@/modules/ledger/cashflow";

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
});
