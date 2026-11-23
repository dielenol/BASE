/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LedgerCashflowPlanner } from "@/components/ledger-cashflow-planner";
import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/intent-prefetch-link", () => ({
  IntentPrefetchLink: ({ children, href }: { children: ReactNode; href: string }) => createElement("a", { href }, children),
}));

const loan: LedgerEntry = {
  id: "loan", title: "대출 상환", amount: 100_000, kind: "expense", cadence: "fixed", category: "대출",
  date: "2026-10-03", occurrenceDay: 3, repeat: "monthly", account: "은행", paymentMethod: "bank-account", settled: false,
  loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 100_000,
    annualInterestRate: 0, totalPaymentMonths: 1, monthlyPaymentAmount: 100_000 },
};

afterEach(cleanup);

// The row starts with the include checkbox, so the date is addressed by name, not position.
const dateCellOf = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-cashflow-cell="date"]')!;

describe("LedgerCashflowPlanner loan dates", () => {
  it("shows the effective date and contractual holiday basis without shifting unrelated card settlements", () => {
    render(createElement(LedgerCashflowPlanner, {
      state: { ...structuredClone(EMPTY_LEDGER_STATE), cashReserve: 150_000, entries: [loan] },
      initialItems: [{ id: "card", date: "2026-09-27", name: "카드 사용", amount: 10_000,
        kind: "expense", paymentMethod: "credit-card", cardPaymentDay: 3 }],
      today: "2026-10-01", defaultEndDate: "2026-10-10",
    }));
    const loanRow = screen.getByText("대출 상환").closest("tr")!;
    const dateCell = dateCellOf(loanRow);
    expect(dateCell).toHaveTextContent("2026-10-06");
    expect(dateCell).toHaveTextContent("기준 10월 3일(토) · 휴일 조정");
    const cardRow = screen.getByText("카드 사용").closest("tr")!;
    expect(dateCellOf(cardRow)).toHaveTextContent(/^2026-10-03$/);
    expect(cardRow).not.toHaveTextContent("휴일 조정");
  });

  it("keeps a linked withdrawal date primary and explains its contractual and scheduled dates", () => {
    const actual: LedgerEntry = { ...loan, id: "actual", title: "실제 출금", loan: null,
      date: "2026-10-07", amount: 100_123, repeat: "none", cadence: "variable", settled: true,
      recurringEntryId: loan.id, recurringOccurrenceDate: "2026-10-03", recurringDecision: "matched" };
    render(createElement(LedgerCashflowPlanner, {
      state: { ...structuredClone(EMPTY_LEDGER_STATE), cashReserve: 150_000, entries: [loan, actual] },
      initialItems: [], today: "2026-10-01", defaultEndDate: "2026-10-10",
    }));
    const row = screen.getByText("실제 출금").closest("tr")!;
    const dateCell = dateCellOf(row);
    expect(dateCell).toHaveTextContent(/^2026-10-07/);
    expect(dateCell).toHaveTextContent("기준 10월 3일(토) · 휴일 조정");
    expect(dateCell).toHaveTextContent("예정 10월 6일(화)");
    expect(row).toHaveTextContent("₩100,123");
    expect(screen.queryByText("대출 상환")).not.toBeInTheDocument();
  });
});
