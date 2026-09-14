/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerCreditCardManager } from "@/components/ledger-credit-card-manager";
import type { CreditCard } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));

const card: CreditCard = {
  id: "45e8dc35-433c-496a-88ef-2ae629ae15c1",
  name: "생활비 카드",
  statementClosingDay: 25,
  paymentDay: 14,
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

describe("LedgerCreditCardManager", () => {
  it("registers a card with its statement closing and payment days", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ creditCard: card }), {
      status: 201,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerCreditCardManager, { creditCards: [], usageCounts: {} }));

    fireEvent.click(screen.getByRole("button", { name: "카드 등록" }));
    const dialog = await screen.findByRole("dialog", { name: "신용카드 등록" });
    fireEvent.change(within(dialog).getByLabelText("카드명"), { target: { value: card.name } });
    fireEvent.change(within(dialog).getByLabelText("청구 마감일"), { target: { value: "25" } });
    fireEvent.change(within(dialog).getByLabelText("결제일"), { target: { value: "14" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "등록" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/ledger/credit-cards");
    expect(request.method).toBe("POST");
    expect(JSON.parse(String(request.body))).toEqual({
      name: card.name,
      statementClosingDay: 25,
      paymentDay: 14,
      monthlyTargetAmount: null,
    });
    expect(toast.success).toHaveBeenCalledWith("신용카드를 등록했습니다.");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("shows the billing schedule and prevents deleting a linked card", async () => {
    render(createElement(LedgerCreditCardManager, {
      creditCards: [card],
      usageCounts: { [card.id]: 2 },
    }));

    expect(screen.getByText("매월 25일 청구 마감 · 14일 결제")).toBeInTheDocument();
    expect(screen.getByText("연결 2개")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `${card.name} 삭제` }));

    const confirmation = await screen.findByRole("alertdialog", {
      name: `${card.name} 카드를 삭제할까요?`,
    });
    expect(within(confirmation).getByText(/현재 2개 항목이 연결/)).toBeInTheDocument();
    expect(within(confirmation).getByRole("button", { name: "삭제" })).toBeDisabled();
  });
});
