/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
