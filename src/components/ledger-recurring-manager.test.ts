/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerRecurringManager } from "@/components/ledger-recurring-manager";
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

vi.mock("@/components/ledger-entry-dialog", () => ({
  LedgerEntryDialog: () => null,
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

beforeEach(() => {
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

describe("LedgerRecurringManager loan deletion", () => {
  it("does not mutate before confirmation and remains retryable after a network failure", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    const confirmMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("confirm", confirmMock);
    render(createElement(LedgerRecurringManager, {
      state: { ...EMPTY_LEDGER_STATE, entries: [loan] },
      today: "2026-07-24",
    }));

    const loansTab = screen.getByRole("tab", { name: "대출" });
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
