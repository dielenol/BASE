// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerLoanPrepaymentDialog, LoanPrepaymentHistory } from "@/components/ledger-loan-prepayment-dialog";
import { type LedgerEntry } from "@/modules/ledger/domain";

const { refresh, success } = vi.hoisted(() => ({ refresh: vi.fn(), success: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success } }));

const entry: LedgerEntry = {
  id: "loan-prepay", title: "중도상환 대출", kind: "expense", cadence: "fixed", category: "대출",
  date: "2026-01-15", amount: 100_000, repeat: "monthly", occurrenceDay: 15,
  account: "은행", settled: true, paymentMethod: "bank-account", aggregationStatus: "included",
  loan: { loanKind: "amortized", principalAmount: 1_200_000, annualInterestRate: 0,
    totalPaymentMonths: 12, monthlyPaymentAmount: 100_000, paymentDay: 15, repaymentMethod: "equal-principal" },
};

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

async function openDialog(saved = entry) {
  render(createElement(LedgerLoanPrepaymentDialog, { entry: saved, today: "2026-01-20" }));
  fireEvent.click(screen.getByRole("button", { name: "중도상환" }));
  return screen.findByRole("dialog", { name: "중도상환 기록" });
}

describe("loan prepayment dialog", () => {
  it("previews both installments when a postponed month-end payment settles next month", async () => {
    render(createElement(LedgerLoanPrepaymentDialog, {
      entry: { ...entry, date: "2026-02-01", occurrenceDay: 28,
        loan: { ...entry.loan!, principalAmount: 300_000, totalPaymentMonths: 3, paymentDay: 28 } },
      today: "2026-02-27",
    }));
    fireEvent.click(screen.getByRole("button", { name: "중도상환" }));
    const dialog = await screen.findByRole("dialog", { name: "중도상환 기록" });
    fireEvent.change(within(dialog).getByLabelText("상환 원금"), { target: { value: "60000" } });
    expect(within(dialog).getByText("다음 달 납입 예상").parentElement).toHaveTextContent("₩160,000");
    expect(within(dialog).getByRole("button", { name: "중도상환 저장" })).toBeEnabled();
  });

  it("previews reduced monthly payments and retries the same event after a network failure", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("상환 원금"), { target: { value: "550000" } });
    fireEvent.change(within(dialog).getByLabelText("정산 이자"), { target: { value: "2000" } });
    fireEvent.change(within(dialog).getByLabelText("중도상환 수수료"), { target: { value: "3000" } });
    expect(within(dialog).getByLabelText("중도상환 미리보기")).toHaveTextContent("₩555,000");
    expect(within(dialog).getByLabelText("중도상환 미리보기")).toHaveTextContent("₩550,000");
    expect(within(dialog).getByLabelText("중도상환 미리보기")).toHaveTextContent("₩50,000");
    fireEvent.click(within(dialog).getByRole("button", { name: "중도상환 저장" }));
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("네트워크 연결을 확인한 뒤 다시 시도해주세요."));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "중도상환 저장" })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole("button", { name: "중도상환 저장" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1].body).toBe(fetchMock.mock.calls[1][1].body);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ principalAmount: 550_000, interestAmount: 2_000, feeAmount: 3_000, date: "2026-01-20" });
  });

  it("can reduce principal without recording an already imported expense", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText("상환 원금"), { target: { value: "100000" } });
    expect(within(dialog).getByRole("checkbox", { name: "가계부 지출도 기록" })).toBeChecked();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "가계부 지출도 기록" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "중도상환 저장" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ principalAmount: 100_000, recordExpense: false });
  });

  it("fills the exact remaining principal for full payoff and previews no future payment", async () => {
    const dialog = await openDialog();
    fireEvent.keyDown(within(dialog).getByRole("combobox", { name: "상환 구분" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "전액 상환" }));
    expect(within(dialog).getByLabelText("상환 원금")).toHaveValue("1,100,000");
    expect(within(dialog).getByLabelText("상환 원금")).toHaveAttribute("readonly");
    expect(within(dialog).getByLabelText("중도상환 미리보기")).toHaveTextContent("납입 없음");
    expect(within(dialog).getByRole("button", { name: "중도상환 저장" })).toBeEnabled();
  });

  it("shows an explicit prospective method for legacy loans and rejects overpayment", async () => {
    const dialog = await openDialog({ ...entry, loan: { ...entry.loan!, repaymentMethod: undefined } });
    expect(within(dialog).getByRole("combobox", { name: "향후 상환 방식" })).toHaveTextContent("원리금균등상환");
    fireEvent.change(within(dialog).getByLabelText("상환 원금"), { target: { value: "1200000" } });
    expect(within(dialog).getByRole("alert")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "중도상환 저장" })).toBeDisabled();
  });

  it("retains the last prospective repayment method for legacy loans", async () => {
    const dialog = await openDialog({ ...entry, loan: { ...entry.loan!, repaymentMethod: undefined, prepayments: [
      { id: "00000000-0000-4000-8000-000000000001", date: "2026-01-16", principalAmount: 100_000, interestAmount: 0, feeAmount: 0, repaymentMethod: "equal-principal" },
    ] } });
    expect(within(dialog).getByRole("combobox", { name: "향후 상환 방식" })).toHaveTextContent("원금균등상환");
  });

  it("directs a manual paid-count correction before permitting a prepayment", async () => {
    const dialog = await openDialog({ ...entry, loan: { ...entry.loan!, paidPaymentCount: 0 } });
    fireEvent.change(within(dialog).getByLabelText("상환 원금"), { target: { value: "100000" } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/회차/);
    expect(within(dialog).getByRole("button", { name: "중도상환 저장" })).toBeDisabled();
  });

  it("requires confirmation for latest cancellation and preserves the dialog after failure", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LoanPrepaymentHistory, { entry: { ...entry, loan: { ...entry.loan!, prepayments: [
      { id: "00000000-0000-4000-8000-000000000001", date: "2026-01-20", principalAmount: 100_000, interestAmount: 2_000, feeAmount: 3_000 },
    ] } } }));
    fireEvent.click(screen.getByRole("button", { name: "최근 중도상환 취소" }));
    const confirmation = await screen.findByRole("alertdialog");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(confirmation).getByRole("button", { name: "상환 기록 취소" }));
    await waitFor(() => {
      expect(within(confirmation).getByRole("alert")).toBeInTheDocument();
      expect(within(confirmation).getByRole("button", { name: "상환 기록 취소" })).toBeEnabled();
    });
    fireEvent.click(within(confirmation).getByRole("button", { name: "상환 기록 취소" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/ledger/loan-prepay/prepayments", expect.objectContaining({ method: "DELETE", body: JSON.stringify({ id: "00000000-0000-4000-8000-000000000001" }) }));
  });
});
