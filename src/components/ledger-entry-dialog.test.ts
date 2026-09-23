/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
import type { CreditCard, LedgerEntry } from "@/modules/ledger/domain";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
const ControlledLedgerEntryDialog = LedgerEntryDialog as ComponentType<
  NonNullable<Parameters<typeof LedgerEntryDialog>[0]>
>;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const fixedEntry: LedgerEntry = {
  id: "fixed-entry",
  title: "월 고정 지출",
  amount: 250_000,
  kind: "expense",
  cadence: "fixed",
  category: "공용 고정지출",
  date: "2026-07-20",
  repeat: "monthly",
  occurrenceDay: 20,
  endDate: "2026-12-31",
  account: "생활비 카드",
  settled: true,
  aggregationStatus: "included",
  installment: { totalAmount: 750_000, totalMonths: 3 },
};

const registeredCard: CreditCard = {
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
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true, value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("LedgerEntryDialog fixed entries", () => {
  it("keeps calculated principal payments read-only in the general ledger editor", () => {
    render(createElement(ControlledLedgerEntryDialog, {
      entry: { ...fixedEntry, installment: null, amount: 112_000, repeat: "monthly", loan: {
        repaymentMethod: "equal-principal", principalAmount: 1_200_000, annualInterestRate: 12,
        totalPaymentMonths: 12, monthlyPaymentAmount: 112_000,
      } },
      trigger: null, open: true,
    }));
    expect(screen.getByLabelText("금액")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("금액")).toHaveValue("112,000");
    expect(screen.getByText(/대출 화면에서 원금·금리·기간을 수정/)).toBeInTheDocument();
  });

  it("disables fields that do not apply and explains settlement", () => {
    render(createElement(ControlledLedgerEntryDialog, {
      entry: fixedEntry,
      trigger: null,
      open: true,
    }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("금액")).toHaveValue("250,000");
    expect(within(dialog).getByLabelText("반복 종료일")).toBeDisabled();
    expect(within(dialog).getByLabelText("할부 총액")).toBeDisabled();
    expect(within(dialog).getByLabelText("할부 개월")).toBeDisabled();
    expect(within(dialog).getByRole("checkbox", { name: "정산 완료" })).toBeDisabled();
    expect(within(dialog).getByText("고정 항목의 종료·재개는 고정 항목 화면에서 관리합니다."))
      .toBeInTheDocument();
    expect(within(dialog).getByText("고정 항목은 예정 회차를 만드는 템플릿이므로 정산 완료를 미리 표시하지 않습니다."))
      .toBeInTheDocument();
  });

  it("keeps the dedicated fixed-item editor recurring and exposes the card payment day", () => {
    render(createElement(ControlledLedgerEntryDialog, {
      entry: fixedEntry,
      fixedMode: true,
      trigger: null,
      open: true,
    }));

    const dialog = screen.getByRole("dialog", { name: "고정 항목 수정" });
    expect(within(dialog).queryByLabelText("고정/변동")).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("checkbox", { name: "정산 완료" })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("카드 결제일")).toHaveValue(14);
  });

  it("does not submit installment or settlement values for a fixed entry", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(ControlledLedgerEntryDialog, {
      entry: fixedEntry,
      trigger: null,
      open: true,
    }));

    const form = screen.getByRole("dialog").querySelector("form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(request.body)) as Record<string, unknown>;

    expect(payload).toMatchObject({
      cadence: "fixed",
      paymentMethod: "credit-card",
      cardPaymentDay: 14,
      installment: null,
      settled: false,
    });
    expect(payload).not.toHaveProperty("endDate");
  });

  it("submits the registered card id and central billing schedule", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(ControlledLedgerEntryDialog, {
      entry: {
        ...fixedEntry,
        paymentMethod: "credit-card",
        creditCardId: registeredCard.id,
      },
      creditCards: [registeredCard],
      fixedMode: true,
      trigger: null,
      open: true,
    }));

    const dialog = screen.getByRole("dialog", { name: "고정 항목 수정" });
    expect(within(dialog).getByText("매월 25일 청구 마감 · 14일 결제"))
      .toBeInTheDocument();
    expect(within(dialog).queryByLabelText("카드 결제일")).not.toBeInTheDocument();

    const form = dialog.querySelector("form");
    fireEvent.submit(form!);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    const payload = JSON.parse(String(request.body)) as Record<string, unknown>;
    expect(payload).toMatchObject({
      account: registeredCard.name,
      paymentMethod: "credit-card",
      creditCardId: registeredCard.id,
      cardPaymentDay: null,
    });
  });

  it.each([false, true])("links a newly registered guide card while preserving the draft (fixed: %s)", async (fixedMode) => {
    const card = { ...registeredCard, name: "Z work Edition2" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ creditCard: card }), {
        status: 201, headers: { "content-type": "application/json" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ entry: { id: "created-entry" } }), {
        status: 201, headers: { "content-type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(ControlledLedgerEntryDialog, {
      creditCards: [], fixedMode, trigger: null, open: true,
    }));
    const entryDialog = screen.getByRole("dialog");
    fireEvent.change(within(entryDialog).getByLabelText("항목명"), { target: { value: "작성 중인 구독" } });
    fireEvent.change(within(entryDialog).getByLabelText("금액"), { target: { value: "12900" } });
    fireEvent.keyDown(within(entryDialog).getByLabelText("등록 카드"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: card.name }));
    const cardDialog = screen.getByRole("dialog", { name: "신용카드 등록" });
    fireEvent.change(within(cardDialog).getByLabelText("청구 마감일"), { target: { value: "25" } });
    fireEvent.change(within(cardDialog).getByLabelText("결제일"), { target: { value: "14" } });
    fireEvent.click(within(cardDialog).getByRole("button", { name: "등록" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "신용카드 등록" })).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(within(entryDialog).getByLabelText("항목명")).toHaveValue("작성 중인 구독");
    expect(within(entryDialog).getByLabelText("금액")).toHaveValue("12,900");
    expect(within(entryDialog).getByLabelText("등록 카드")).toHaveTextContent(card.name);
    expect(within(entryDialog).getByText("매월 25일 청구 마감 · 14일 결제")).toBeInTheDocument();
    fireEvent.submit(entryDialog.querySelector("form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [url, request] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/v1/ledger");
    expect(JSON.parse(String(request.body))).toMatchObject({
      title: "작성 중인 구독", amount: 12_900, paymentMethod: "credit-card",
      account: card.name, creditCardId: card.id, cardPaymentDay: null,
      cadence: fixedMode ? "fixed" : "variable",
    });
  });
});
