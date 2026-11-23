/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerFixedManager, LedgerLoanManager } from "@/components/ledger-recurring-manager";
import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("sonner", () => ({ toast }));

vi.mock("@/components/page-header", () => ({
  PageHeader: () => null,
}));

const loan: LedgerEntry = {
  id: "loan-1",
  title: "테스트 주택 대출",
  amount: 900_000,
  kind: "expense",
  cadence: "fixed",
  category: "대출",
  date: "2026-01-15",
  repeat: "monthly",
  occurrenceDay: 15,
  account: "테스트 은행",
  settled: true,
  paymentMethod: "bank-account",
  aggregationStatus: "included",
  loan: {
    loanKind: "amortized",
    principalAmount: 100_000_000,
    annualInterestRate: 4.5,
    totalPaymentMonths: 360,
    monthlyPaymentAmount: 900_000,
    paymentDay: 15,
  },
};

const recurringIncome: LedgerEntry = {
  id: "income-1",
  title: "테스트 월급",
  amount: 3_200_000,
  kind: "income",
  cadence: "fixed",
  category: "기타",
  date: "2026-01-25",
  repeat: "monthly",
  occurrenceDay: 25,
  account: "테스트 은행",
  settled: true,
  paymentMethod: "bank-account",
  aggregationStatus: "included",
};

const recurringExpense: LedgerEntry = {
  id: "expense-1",
  title: "테스트 구독",
  amount: 14_900,
  kind: "expense",
  cadence: "fixed",
  category: "개인 고정지출",
  date: "2026-01-22",
  repeat: "monthly",
  occurrenceDay: 22,
  account: "테스트 카드",
  settled: true,
  paymentMethod: "credit-card",
  aggregationStatus: "included",
};

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  vi.stubGlobal("ResizeObserver", class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("LedgerRecurringManager recurring entries", () => {
  it("keeps variable recurring entries out of the fixed-item editor", () => {
    const endedVariableRecurring: LedgerEntry = {
      ...recurringExpense,
      id: "variable-recurring",
      title: "종료된 변동 반복 지출",
      cadence: "variable",
      endDate: "2026-06-30",
    };

    render(createElement(LedgerFixedManager, {
      state: {
        ...EMPTY_LEDGER_STATE,
        entries: [recurringExpense, endedVariableRecurring],
      },
      today: "2026-07-24",
    }));

    expect(screen.getByRole("button", { name: "테스트 구독 수정 화면 열기" }))
      .toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "종료된 변동 반복 지출 수정 화면 열기" }))
      .not.toBeInTheDocument();
  });

  it("sorts daily entries first and monthly entries by occurrence day", () => {
    const firstDayExpense: LedgerEntry = {
      ...recurringExpense,
      id: "expense-first-day",
      title: "첫날 자동이체",
      date: "2026-01-01",
      occurrenceDay: 1,
    };
    const dailyExpense: LedgerEntry = {
      ...recurringExpense,
      id: "expense-daily",
      title: "매일 생활비",
      repeat: "daily",
      occurrenceDay: null,
    };

    render(createElement(LedgerFixedManager, {
      state: {
        ...EMPTY_LEDGER_STATE,
        entries: [recurringIncome, recurringExpense, firstDayExpense, dailyExpense],
      },
      today: "2026-07-24",
    }));

    expect(screen.getAllByRole("button", { name: /수정 화면 열기$/ })
      .map((button) => button.getAttribute("aria-label")))
      .toEqual([
        "매일 생활비 수정 화면 열기",
        "첫날 자동이체 수정 화면 열기",
        "테스트 구독 수정 화면 열기",
        "테스트 월급 수정 화면 열기",
      ]);
  });

  it("distinguishes income and expenses with signed, color-coded amounts", () => {
    render(createElement(LedgerFixedManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [recurringIncome, recurringExpense] },
      today: "2026-07-24",
    }));

    const incomeAmount = screen.getByLabelText("수입 ₩3,200,000");
    const expenseAmount = screen.getByLabelText("지출 ₩14,900");

    expect(incomeAmount).toHaveTextContent("+₩3,200,000");
    expect(incomeAmount).toHaveClass("text-emerald-700");
    expect(expenseAmount).toHaveTextContent("−₩14,900");
    expect(expenseAmount).toHaveClass("text-orange-700");

    expect(screen.getByRole("group", { name: "고정 수입 합계" }))
      .toHaveTextContent("+₩3,200,000");
    expect(screen.getByRole("group", { name: "고정 지출 합계" }))
      .toHaveTextContent("−₩14,900");
    expect(screen.getByText(/신용카드 · 테스트 카드 · 카드 연결 필요 · 임시 결제 14일/))
      .toBeInTheDocument();
  });

  it("opens the entry editor from the row body", async () => {
    render(createElement(LedgerFixedManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [recurringIncome] },
      today: "2026-07-24",
    }));

    const rowBody = screen.getByRole("button", {
      name: `${recurringIncome.title} 수정 화면 열기`,
    });
    expect(rowBody).toHaveClass("cursor-pointer");
    expect(rowBody).toHaveAttribute("data-size", "content");
    expect(rowBody).not.toHaveClass("sm:h-8");

    fireEvent.click(rowBody);

    const editor = await screen.findByRole("dialog", { name: "고정 항목 수정" });
    expect(within(editor).getByLabelText("항목명")).toHaveValue(recurringIncome.title);
  });
});

describe("LedgerRecurringManager loans", () => {
  const monthlyLoan: LedgerEntry = {
    ...loan,
    amount: 112_000,
    loan: {
      ...loan.loan!,
      principalAmount: 1_200_000,
      annualInterestRate: 12,
      totalPaymentMonths: 12,
      monthlyPaymentAmount: 112_000,
      repaymentMethod: "equal-principal",
    },
  };

  it("shows the contractual holiday and waits until the adjusted banking day to reflect payment", () => {
    const holidayLoan: LedgerEntry = { ...monthlyLoan, date: "2026-10-03", occurrenceDay: 3,
      loan: { ...monthlyLoan.loan!, paymentDay: 3 } };
    const { rerender } = render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [holidayLoan] }, today: "2026-10-05",
    }));
    expect(screen.getByText("10월 6일(화) 납입 예정")).toBeInTheDocument();
    expect(screen.getByText("기준 10월 3일(토) · 휴일 조정")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "전체 상환 현황" })).getByText("0%")).toBeInTheDocument();
    rerender(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [holidayLoan] }, today: "2026-10-06",
    }));
    expect(screen.getByText("10월 6일(화) 납입 반영(일정 기준)")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "전체 상환 현황" })).getByText("8.3%")).toBeInTheDocument();
  });

  it("includes the rolled installment and current installment once each in the cash month", () => {
    const rollover: LedgerEntry = { ...monthlyLoan, date: "2026-02-28", occurrenceDay: 28,
      amount: 100_000, loan: { ...monthlyLoan.loan!, principalAmount: 300_000, totalPaymentMonths: 3,
        annualInterestRate: 0, monthlyPaymentAmount: 100_000, paymentDay: 28 } };
    const { rerender } = render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [rollover] }, today: "2026-02-28",
    }));
    expect(screen.getByRole("group", { name: "2월 총 납입" })).toHaveTextContent("₩0");
    expect(screen.getByText("다음 납입 3월 3일(화)")).toBeInTheDocument();
    expect(screen.getByText("기준 2월 28일(토) · 휴일 조정")).toBeInTheDocument();
    rerender(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [rollover] }, today: "2026-03-01",
    }));
    expect(screen.getByRole("group", { name: "3월 총 납입" })).toHaveTextContent("₩200,000");
    expect(screen.getAllByRole("group", { name: `${rollover.title} 월 납입금` })).toHaveLength(2);
    expect(screen.getByText("3월 3일(화) 납입 예정")).toBeInTheDocument();
    expect(screen.getByText("3월 30일(월) 납입 예정")).toBeInTheDocument();
    expect(screen.getByText("2월분 · 1회차")).toBeInTheDocument();
    expect(screen.getByText("3월분 · 2회차")).toBeInTheDocument();
  });

  it("totals remaining principal and future interest across current and upcoming loans", () => {
    const futureLoan: LedgerEntry = {
      ...monthlyLoan, id: "future-loan", date: "2026-08-15",
    };
    const { rerender } = render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan, futureLoan] }, today: "2026-07-24",
    }));

    const summary = within(screen.getByRole("group", { name: "전체 상환 현황" }));
    expect(summary.getByText("29.2%")).toBeInTheDocument();
    expect(summary.getByText("₩700,000 / ₩2,400,000")).toBeInTheDocument();
    expect(summary.getByText("남은 원금").parentElement).toHaveTextContent("₩1,700,000");
    expect(summary.getByText("남은 이자").parentElement).toHaveTextContent("₩93,000");

    rerender(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan, futureLoan] }, today: "2027-08-24",
    }));
    expect(summary.getByText("100%")).toBeInTheDocument();
    expect(summary.getByText("남은 원금").parentElement).toHaveTextContent("₩0");
    expect(summary.getByText("남은 이자").parentElement).toHaveTextContent("₩0");
  });

  it("does not present an incomplete interest total while a credit line has outstanding principal", () => {
    const creditLine: LedgerEntry = {
      ...monthlyLoan, id: "credit-line",
      loan: { ...monthlyLoan.loan!, loanKind: "credit-line", paidPrincipalAmount: 200_000 },
    };
    const { rerender } = render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan, creditLine] }, today: "2026-07-24",
    }));
    const summary = within(screen.getByRole("group", { name: "전체 상환 현황" }));
    expect(summary.getByText("남은 원금").parentElement).toHaveTextContent("₩1,500,000");
    expect(summary.getByText("남은 이자").parentElement).toHaveTextContent("산정 불가");

    rerender(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan, {
        ...creditLine, loan: { ...creditLine.loan!, paidPrincipalAmount: 1_200_000 },
      }] }, today: "2026-07-24",
    }));
    expect(summary.getByText("남은 원금").parentElement).toHaveTextContent("₩500,000");
    expect(summary.getByText("남은 이자").parentElement).toHaveTextContent("₩15,000");
  });

  it("shows the estimated principal and interest below each collapsed monthly payment", () => {
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan] }, today: "2026-07-24",
    }));

    const monthlyAmount = screen.getByRole("group", { name: `${monthlyLoan.title} 월 납입금` });
    expect(monthlyAmount).toHaveTextContent("월 ₩106,000");
    expect(monthlyAmount).toHaveTextContent("원금 ₩100,000");
    expect(monthlyAmount).toHaveTextContent("이자 ₩6,000");
    expect(monthlyAmount).toHaveTextContent("추정");
    expect(screen.queryByText("7월 납입 상세")).not.toBeInTheDocument();
  });

  it("shows each contributing loan for every regular monthly metric and restores focus on close", async () => {
    const user = userEvent.setup();
    const second: LedgerEntry = { ...monthlyLoan, id: "loan-2", title: "두 번째 대출", amount: 56_000,
      loan: { ...monthlyLoan.loan!, principalAmount: 600_000, monthlyPaymentAmount: 56_000 } };
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan, second] }, today: "2026-07-24",
    }));

    expect(screen.getByRole("group", { name: "7월 총 납입" })).toHaveTextContent("₩159,000");
    expect(screen.queryByRole("button", { name: "전체 상환율 자세히보기" })).not.toBeInTheDocument();
    for (const [metric, expected, firstAmount, secondAmount] of [
      ["총 납입", "₩159,000", "₩106,000", "₩53,000"],
      ["원금", "₩150,000", "₩100,000", "₩50,000"],
      ["이자", "₩9,000", "₩6,000", "₩3,000"],
    ]) {
      const trigger = screen.getByRole("button", { name: `7월 ${metric} 자세히보기` });
      await user.click(trigger);
      const dialog = await screen.findByRole("dialog", { name: `7월 ${metric} 상세` });
      const regular = within(dialog).getByRole("region", { name: "정기 납입" });
      expect(within(within(regular).getByRole("group", { name: `${monthlyLoan.title} 2026-07-15` })).getByLabelText("포함 금액")).toHaveTextContent(firstAmount);
      expect(within(within(regular).getByRole("group", { name: `${second.title} 2026-07-15` })).getByLabelText("포함 금액")).toHaveTextContent(secondAmount);
      expect(within(dialog).getByRole("group", { name: "상세 합계" })).toHaveTextContent(expected);
      expect(within(dialog).getByText(/원금·이자 배분.*추정치/)).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(trigger).toHaveFocus();
    }
  });

  it("uses a matched actual payment in the card and breakdown without labeling its split as exact", async () => {
    const actual: LedgerEntry = { ...monthlyLoan, id: "actual", title: "실제 납입", loan: undefined,
      amount: 108_000, cadence: "variable", repeat: "none", date: "2026-07-17",
      recurringEntryId: monthlyLoan.id, recurringOccurrenceDate: "2026-07-15", recurringDecision: "matched" };
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [monthlyLoan, actual] }, today: "2026-07-24",
    }));
    const monthlyAmount = screen.getByRole("group", { name: `${monthlyLoan.title} 월 납입금` });
    expect(monthlyAmount).toHaveTextContent("월 ₩108,000");
    expect(monthlyAmount).toHaveTextContent("원금 ₩100,000");
    expect(monthlyAmount).toHaveTextContent("이자 ₩8,000");
    fireEvent.click(screen.getByRole("button", { name: "7월 이자 자세히보기" }));
    const dialog = await screen.findByRole("dialog", { name: "7월 이자 상세" });
    const row = within(dialog).getByRole("group", { name: `${monthlyLoan.title} 2026-07-17` });
    expect(row).toHaveTextContent("실제 거래 연결");
    expect(within(row).getByLabelText("포함 금액")).toHaveTextContent("₩8,000");
    expect(within(dialog).getByText(/추정치이며, 실제 거래를 연결해도 동일합니다/)).toBeInTheDocument();
  });

  it("keeps multiple same-day prepayments separate with interest and fee breakdowns", async () => {
    const saved: LedgerEntry = { ...monthlyLoan, amount: 100_000, loan: { ...monthlyLoan.loan!,
      annualInterestRate: 0, monthlyPaymentAmount: 100_000, prepayments: [
        { id: "prepayment-1", date: "2026-07-20", principalAmount: 100_000, interestAmount: 2_000, feeAmount: 3_000 },
        { id: "prepayment-2", date: "2026-07-20", principalAmount: 50_000, interestAmount: 500, feeAmount: 0 },
      ] } };
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [saved] }, today: "2026-07-24",
    }));
    expect(screen.getByRole("group", { name: "7월 총 납입" })).toHaveTextContent("₩255,500");
    const expectations = [
      ["총 납입", "₩255,500", "₩105,000", "₩50,500"],
      ["중도상환 원금", "₩150,000", "₩100,000", "₩50,000"],
      ["중도상환 이자·수수료", "₩5,500", "₩5,000", "₩500"],
    ];
    for (const [metric, total, first, second] of expectations) {
      fireEvent.click(screen.getByRole("button", { name: `7월 ${metric} 자세히보기` }));
      const dialog = await screen.findByRole("dialog", { name: `7월 ${metric} 상세` });
      const rows = within(within(dialog).getByRole("region", { name: "중도상환" })).getAllByRole("group", { name: `${saved.title} 2026-07-20` });
      expect(rows).toHaveLength(2);
      expect(within(rows[0]).getByLabelText("포함 금액")).toHaveTextContent(first);
      expect(within(rows[1]).getByLabelText("포함 금액")).toHaveTextContent(second);
      expect(within(dialog).getByRole("group", { name: "상세 합계" })).toHaveTextContent(total);
      if (metric !== "중도상환 원금") {
        expect(rows[0]).toHaveTextContent("이자₩2,000");
        expect(rows[0]).toHaveTextContent("수수료₩3,000");
        expect(rows[1]).toHaveTextContent("수수료₩0");
      }
      if (metric === "총 납입") {
        expect(within(dialog).getByRole("region", { name: "정기 납입" })).toHaveTextContent("₩100,000");
      } else {
        expect(within(dialog).queryByRole("region", { name: "정기 납입" })).not.toBeInTheDocument();
      }
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    }
  });

  it("shows zero-interest contributors and an empty detail when no payment is scheduled", async () => {
    const saved: LedgerEntry = { ...monthlyLoan, amount: 100_000, loan: { ...monthlyLoan.loan!, annualInterestRate: 0, monthlyPaymentAmount: 100_000 } };
    const { rerender } = render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [saved] }, today: "2026-07-24",
    }));
    fireEvent.click(screen.getByRole("button", { name: "7월 이자 자세히보기" }));
    let dialog = await screen.findByRole("dialog", { name: "7월 이자 상세" });
    expect(within(dialog).getByLabelText("포함 금액")).toHaveTextContent("₩0");
    expect(within(dialog).queryByText(/포함된 납입 내역이 없습니다/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    rerender(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [{ ...saved, endDate: "2026-06-30" }] }, today: "2026-07-24",
    }));
    expect(screen.queryByRole("group", { name: `${saved.title} 월 납입금` })).not.toBeInTheDocument();
    expect(screen.getByText("7월 납입 없음")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "7월 총 납입 자세히보기" }));
    dialog = await screen.findByRole("dialog", { name: "7월 총 납입 상세" });
    expect(within(dialog).getByText("이번 달 합계에 포함된 납입 내역이 없습니다.")).toBeInTheDocument();
    expect(within(dialog).getByRole("group", { name: "상세 합계" })).toHaveTextContent("₩0");
  });

  it("includes recorded prepayments even when the regular monthly payment is absent", async () => {
    const saved: LedgerEntry = { ...monthlyLoan, endDate: "2026-07-10", loan: { ...monthlyLoan.loan!,
      prepayments: [{ id: "only-prepayment", date: "2026-07-01", principalAmount: 100_000, interestAmount: 1_000, feeAmount: 2_000 }],
    } };
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [saved] }, today: "2026-07-24",
    }));
    expect(screen.getByText("7월 납입 없음")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "7월 원금" })).toHaveTextContent("₩0");
    expect(screen.getByRole("group", { name: "7월 총 납입" })).toHaveTextContent("₩103,000");
    fireEvent.click(screen.getByRole("button", { name: "7월 총 납입 자세히보기" }));
    const dialog = await screen.findByRole("dialog", { name: "7월 총 납입 상세" });
    expect(within(dialog).queryByRole("region", { name: "정기 납입" })).not.toBeInTheDocument();
    const row = within(within(dialog).getByRole("region", { name: "중도상환" })).getByRole("group", { name: `${saved.title} 2026-07-01` });
    expect(within(row).getByLabelText("포함 금액")).toHaveTextContent("₩103,000");
    expect(row).toHaveTextContent("원금₩100,000");
    expect(row).toHaveTextContent("이자₩1,000");
    expect(row).toHaveTextContent("수수료₩2,000");
  });

  it("keeps legacy terms editable beyond the automatic calculation limits", async () => {
    const saved = { ...loan, loan: { ...loan.loan!, annualInterestRate: 101, totalPaymentMonths: 1_201 } };
    render(createElement(LedgerLoanManager, { state: { ...EMPTY_LEDGER_STATE, entries: [saved] }, today: "2026-07-24" }));
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    const editor = await screen.findByRole("dialog", { name: "대출 수정" });
    const form = within(editor).getByRole("button", { name: "수정" }).closest("form")!;
    expect(form.checkValidity()).toBe(true);
    fireEvent.keyDown(within(editor).getByRole("combobox", { name: "상환 방식" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "원리금균등상환" }));
    expect(form.checkValidity()).toBe(false);
  });

  it("keeps legacy amounts until a method is selected and calculates decreasing principal payments", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerLoanManager, { state: { ...EMPTY_LEDGER_STATE, entries: [loan] }, today: "2026-07-24" }));
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    const editor = await screen.findByRole("dialog", { name: "대출 수정" });
    expect(within(editor).getByLabelText("월 납입/이자")).toHaveValue("900,000");
    expect(within(editor).getByRole("combobox", { name: "상환 방식" })).toHaveTextContent("직접 입력");
    fireEvent.keyDown(within(editor).getByRole("combobox", { name: "상환 방식" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "원금균등상환" }));
    fireEvent.change(within(editor).getByLabelText("원금/사용액"), { target: { value: "1200000" } });
    fireEvent.change(within(editor).getByLabelText("연 이율(%)"), { target: { value: "12" } });
    fireEvent.change(within(editor).getByLabelText("총 상환개월"), { target: { value: "12" } });
    expect(within(editor).getByLabelText("첫 회차 납입액 (자동)")).toHaveValue("112,000");
    expect(within(editor).getByLabelText("첫 회차 납입액 (자동)")).toHaveAttribute("readonly");
    expect(within(editor).getByText("₩101,000")).toBeInTheDocument();
    fireEvent.click(within(editor).getByRole("button", { name: "수정" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ amount: 112_000, loan: { repaymentMethod: "equal-principal", monthlyPaymentAmount: 112_000 } });
  });

  it("calculates equal payments on demand, allows a bank amount, and restores the saved amount on reopen", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = { ...loan, amount: 107_000, loan: { ...loan.loan!, repaymentMethod: "equal-payment" as const, principalAmount: 1_200_000, annualInterestRate: 12, totalPaymentMonths: 12, monthlyPaymentAmount: 107_000 } };
    render(createElement(LedgerLoanManager, { state: { ...EMPTY_LEDGER_STATE, entries: [saved] }, today: "2026-07-24" }));
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    let editor = await screen.findByRole("dialog", { name: "대출 수정" });
    const amount = within(editor).getByLabelText("월 납입/이자");
    expect(amount).toHaveValue("107,000");
    fireEvent.click(within(editor).getByRole("button", { name: "월 납입액 계산" }));
    expect(amount).toHaveValue("106,619");
    fireEvent.change(amount, { target: { value: "12000" } });
    expect(within(editor).getByRole("button", { name: "수정" })).toBeDisabled();
    fireEvent.change(amount, { target: { value: "107001" } });
    fireEvent.click(within(editor).getByRole("button", { name: "수정" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ amount: 107_001, loan: { repaymentMethod: "equal-payment", monthlyPaymentAmount: 107_001 } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "수정" }));
    editor = await screen.findByRole("dialog", { name: "대출 수정" });
    expect(within(editor).getByLabelText("월 납입/이자")).toHaveValue("107,000");
  });

  it("shows the monthly totals, repayment rates, interest rate, and expandable payment detail", async () => {
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [loan] },
      today: "2026-07-24",
    }));

    const loansTab = screen.getByRole("tab", { name: "대출 현황" });
    fireEvent.mouseDown(loansTab, { button: 0, ctrlKey: false });
    await waitFor(() => expect(loansTab).toHaveAttribute("aria-selected", "true"));

    expect(screen.getByText("7월 납입 계획")).toBeInTheDocument();
    expect(screen.getByText("납입 반영 1건 · 확인 필요 0건 · 예정 0건")).toBeInTheDocument();
    expect(screen.getByText("7월 원금")).toBeInTheDocument();
    expect(screen.getByText("₩277,778")).toBeInTheDocument();
    expect(screen.getByText("7월 이자")).toBeInTheDocument();
    expect(screen.getByText("₩622,222")).toBeInTheDocument();
    expect(screen.getByText("전체 상환율")).toBeInTheDocument();
    expect(screen.getByText("1.9%")).toBeInTheDocument();
    expect(screen.getByText("상환율 1.9%")).toBeInTheDocument();
    expect(screen.getByText(/연 4.5%/)).toBeInTheDocument();
    expect(screen.getByText("상환 중")).toHaveClass("bg-foreground/6", "text-foreground");
    expect(screen.getByText("7월 15일 납입 반영(일정 기준)"))
      .toHaveClass("text-emerald-700");

    const loanDetails = screen.getByRole("button", { name: new RegExp(loan.title) });
    expect(loanDetails).toHaveAttribute("data-size", "content");
    expect(loanDetails).not.toHaveClass("sm:h-8");
    fireEvent.click(loanDetails);

    expect(await screen.findByText("7월 납입 상세")).toBeInTheDocument();
    expect(screen.getByText("7월 15일 · 7회차")).toBeInTheDocument();
    expect(screen.getByText("납입 반영(일정 기준)")).toHaveClass("bg-emerald-100", "text-emerald-700");
    expect(screen.getByText(/납입일을 기준으로 자동 반영했습니다. 다른 계좌에서 납입해도 거래 연결은 필요하지 않습니다/))
      .toBeInTheDocument();
  });

  it("reflects the payment when today reaches the due date without persisting a confirmation", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const state = { ...EMPTY_LEDGER_STATE, entries: [loan] };
    const original = structuredClone(state);
    const { rerender } = render(createElement(LedgerLoanManager, {
      state,
      today: "2026-07-14",
    }));

    const loansTab = screen.getByRole("tab", { name: "대출 현황" });
    fireEvent.mouseDown(loansTab, { button: 0, ctrlKey: false });
    await waitFor(() => expect(loansTab).toHaveAttribute("aria-selected", "true"));

    expect(screen.getByText("7월 15일 납입 예정"))
      .toHaveClass("text-amber-700");
    expect(screen.getByText("납입 반영 0건 · 확인 필요 0건 · 예정 1건")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(loan.title) }));
    expect(screen.getByText(/납입일에 일정 기준으로 자동 반영됩니다/)).toBeInTheDocument();

    for (const today of ["2026-07-15", "2026-07-16"]) {
      rerender(createElement(LedgerLoanManager, { state, today }));
      expect(screen.getByText("7월 15일 납입 반영(일정 기준)")).toBeInTheDocument();
      expect(screen.getByText("납입 반영 1건 · 확인 필요 0건 · 예정 0건")).toBeInTheDocument();
      expect(screen.getByText(/납입일을 기준으로 자동 반영했습니다/)).toBeInTheDocument();
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state).toEqual(original);
  });

  it.each([
    [0, "납입 확인 필요", "납입 반영 0건 · 확인 필요 1건 · 예정 0건", "직접 입력한 납입 회차에 포함되지 않았습니다."],
    [7, "납입 확인", "납입 반영 1건 · 확인 필요 0건 · 예정 0건", "직접 입력한 납입 회차를 기준으로 확인했습니다."],
  ])("shows the manual payment override for a paid count of %s", (paidPaymentCount, status, totals, detail) => {
    const saved = { ...loan, loan: { ...loan.loan!, paidPaymentCount } };
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [saved] },
      today: "2026-07-24",
    }));

    expect(screen.getByText(`7월 15일 ${status}`)).toBeInTheDocument();
    expect(screen.getByText(totals)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(loan.title) }));
    expect(screen.getByText(status, { exact: true })).toBeInTheDocument();
    expect(screen.getByText(detail, { exact: false })).toBeInTheDocument();
  });

  it("uses a linked actual withdrawal over a manual zero count", () => {
    const saved = { ...loan, loan: { ...loan.loan!, paidPaymentCount: 0 } };
    const actual: LedgerEntry = {
      ...loan,
      id: "actual-payment",
      title: "다른 계좌 납입",
      account: "다른 은행",
      loan: undefined,
      amount: 890_000,
      cadence: "variable",
      repeat: "none",
      date: "2026-07-17",
      recurringEntryId: loan.id,
      recurringOccurrenceDate: "2026-07-15",
      recurringDecision: "matched",
    };
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [saved, actual] },
      today: "2026-07-24",
    }));

    expect(screen.getByText("7월 17일 납입 확인")).toBeInTheDocument();
    expect(screen.getByText("월 ₩890,000")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(loan.title) }));
    expect(screen.getByText(/7월 17일 실제 거래 ₩890,000가 연결되었습니다/)).toBeInTheDocument();
  });

  it("does not mutate before confirmation and remains retryable after a network failure", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    const confirmMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", confirmMock);
    render(createElement(LedgerLoanManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [loan] },
      today: "2026-07-24",
    }));

    const loansTab = screen.getByRole("tab", { name: "대출 현황" });
    fireEvent.mouseDown(loansTab, { button: 0, ctrlKey: false });
    await waitFor(() => expect(loansTab).toHaveAttribute("aria-selected", "true"));
    fireEvent.click(await screen.findByRole("button", { name: "수정" }));
    const editor = await screen.findByRole("dialog", { name: "대출 수정" });
    fireEvent.click(within(editor).getByRole("button", { name: "삭제" }));

    const confirmation = await screen.findByRole("alertdialog", {
      name: `${loan.title} 대출 항목을 삭제할까요?`,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(confirmMock).not.toHaveBeenCalled();

    fireEvent.click(within(confirmation).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    fireEvent.click(within(editor).getByRole("button", { name: "삭제" }));

    let confirmButton = within(await screen.findByRole("alertdialog"))
      .getByRole("button", { name: "삭제" });
    fireEvent.click(confirmButton);
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      const retryDialog = screen.getByRole("alertdialog");
      expect(retryDialog).toBeInTheDocument();
      expect(within(retryDialog).getByRole("button", { name: "삭제" })).toBeEnabled();
    });

    confirmButton = within(screen.getByRole("alertdialog"))
      .getByRole("button", { name: "삭제" });
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(toast.success).toHaveBeenCalledWith("대출을 삭제했습니다.");
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("dialog", { name: "대출 수정" })).not.toBeInTheDocument();
      expect(refresh).toHaveBeenCalledOnce();
    });
  });
});


it("does not double-count a future replacement series before it starts", () => {
  render(createElement(LedgerFixedManager, { state: { ...EMPTY_LEDGER_STATE, entries: [
    { ...recurringExpense, endDate: "2026-10-21" },
    { ...recurringExpense, id: "future-series", title: "변경 예정 구독", amount: 20_000, date: "2026-10-22" },
  ] }, today: "2026-09-22" }));
  expect(screen.getByRole("group", { name: "고정 지출 합계" })).toHaveTextContent("₩14,900");
  expect(screen.getByText("시작 예정")).toBeInTheDocument();
});


it("shows prepayments separately and locks financial terms while preserving paid-count editing", async () => {
  const saved: LedgerEntry = { ...loan, amount: 100_000, date: "2026-01-15", loan: { ...loan.loan!,
    principalAmount: 1_200_000, annualInterestRate: 0, totalPaymentMonths: 12,
    monthlyPaymentAmount: 100_000, repaymentMethod: "equal-principal", prepayments: [
      { id: "00000000-0000-4000-8000-000000000001", date: "2026-07-20", principalAmount: 100_000, interestAmount: 2_000, feeAmount: 3_000 },
    ] } };
  render(createElement(LedgerLoanManager, { state: { ...EMPTY_LEDGER_STATE, entries: [saved] }, today: "2026-07-24" }));
  expect(screen.getByText("7월 중도상환 원금")).toBeInTheDocument();
  expect(screen.getByText("7월 중도상환 이자·수수료")).toBeInTheDocument();
  expect(screen.getByRole("region", { name: `${saved.title} 중도상환 이력` })).toHaveTextContent("₩3,000");
  expect(screen.getByRole("button", { name: "일정 종료" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "수정" }));
  const editor = await screen.findByRole("dialog", { name: "대출 수정" });
  expect(within(editor).getByLabelText("원금/사용액")).toHaveAttribute("readonly");
  expect(within(editor).getByRole("combobox", { name: "대출 종류" })).toBeDisabled();
  expect(within(editor).getByLabelText("첫 납입일")).toBeDisabled();
  expect(within(editor).getByLabelText("확인한 납입 회차")).toBeEnabled();
  const paidCount = within(editor).getByLabelText("확인한 납입 회차") as HTMLInputElement;
  fireEvent.change(paidCount, { target: { value: "6" } });
  expect(paidCount.checkValidity()).toBe(false);
  fireEvent.change(paidCount, { target: { value: "7" } });
  expect(paidCount.checkValidity()).toBe(true);
  expect(within(editor).getByLabelText("대출명")).toBeEnabled();
});
