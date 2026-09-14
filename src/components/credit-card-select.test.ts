/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CreditCardSelect } from "@/components/credit-card-select";
import { CREDIT_CARD_CATALOG } from "@/modules/ledger/credit-card-catalog";
import type { CreditCard } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(), toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));

const card: CreditCard = {
  id: "45e8dc35-433c-496a-88ef-2ae629ae15c1",
  name: "네이버 현대카드", statementClosingDay: 25, paymentDay: 14,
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openCards() {
  fireEvent.keyDown(screen.getByRole("combobox"), { key: "ArrowDown" });
}

describe("CreditCardSelect", () => {
  it("shows an unlinked label and blocks selection while saving", () => {
    const onValueChange = vi.fn();
    render(createElement(CreditCardSelect, {
      id: "card", creditCards: [card], value: null, onValueChange,
      disabled: true, emptyLabel: "카드 미연결",
    }));
    expect(screen.getByRole("combobox")).toBeDisabled();
    expect(screen.getByRole("combobox")).toHaveTextContent("카드 미연결");
    expect(onValueChange).not.toHaveBeenCalled();
  });
  it("offers all five guide cards even before any card is registered", () => {
    render(createElement(CreditCardSelect, {
      id: "card", creditCards: [], value: null, onValueChange: vi.fn(),
    }));
    openCards();
    for (const product of CREDIT_CARD_CATALOG) {
      expect(screen.getByRole("option", { name: product.name })).toBeInTheDocument();
    }
  });

  it("reuses a registered card without offering a duplicate registration", () => {
    const onValueChange = vi.fn();
    render(createElement(CreditCardSelect, {
      id: "card", creditCards: [card], value: null, onValueChange,
    }));
    openCards();
    expect(screen.getAllByRole("option", { name: card.name })).toHaveLength(1);
    fireEvent.click(screen.getByRole("option", { name: card.name }));
    expect(onValueChange).toHaveBeenCalledWith(card);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reuses a catalog card with a custom name without offering its product again", () => {
    const renamedCard = { ...card, name: "생활비 카드", catalogCardId: "hyundai-naver" };
    const onValueChange = vi.fn();
    render(createElement(CreditCardSelect, {
      id: "card", creditCards: [renamedCard], value: null, onValueChange,
    }));
    openCards();
    expect(screen.queryByRole("option", { name: "네이버 현대카드" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: renamedCard.name }));
    expect(onValueChange).toHaveBeenCalledWith(renamedCard);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("registers and selects a guide card without submitting its parent form or waiting for refresh", async () => {
    const savedCard = { ...card, name: "온라인 결제 카드", catalogCardId: "hyundai-naver" };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ creditCard: savedCard }), {
      status: 201, headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const submitParent = vi.fn((event) => event.preventDefault());
    function Form() {
      const [value, setValue] = useState<CreditCard | null>(null);
      return createElement("form", { onSubmit: submitParent },
        createElement("input", { "aria-label": "지출명", defaultValue: "작성 중인 지출" }),
        createElement(CreditCardSelect, { id: "card", creditCards: [], value, onValueChange: setValue }));
    }
    render(createElement(Form));
    openCards();
    fireEvent.click(screen.getByRole("option", { name: card.name }));
    const dialog = screen.getByRole("dialog", { name: "신용카드 등록" });
    expect(within(dialog).getByLabelText("카드명")).toHaveValue(card.name);
    expect(within(dialog).getByLabelText("청구 마감일")).toHaveValue(null);
    expect(within(dialog).getByLabelText("결제일")).toHaveValue(null);
    expect(within(dialog).getByLabelText("청구 마감일")).toBeRequired();
    expect(within(dialog).getByLabelText("결제일")).toBeRequired();
    fireEvent.change(within(dialog).getByLabelText("카드명"), { target: { value: savedCard.name } });
    fireEvent.change(within(dialog).getByLabelText("청구 마감일"), { target: { value: "25" } });
    fireEvent.change(within(dialog).getByLabelText("결제일"), { target: { value: "14" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "등록" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: savedCard.name, catalogCardId: "hyundai-naver", statementClosingDay: 25, paymentDay: 14,
      monthlyTargetAmount: null,
    });
    expect(submitParent).not.toHaveBeenCalled();
    expect(screen.getByLabelText("지출명")).toHaveValue("작성 중인 지출");
    expect(screen.getByRole("combobox")).toHaveTextContent(savedCard.name);
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveFocus());
    openCards();
    expect(screen.getAllByRole("option", { name: savedCard.name })).toHaveLength(1);
    expect(screen.queryByRole("option", { name: card.name })).not.toBeInTheDocument();
  });

  it("keeps the previous selection when registration is cancelled or fails", async () => {
    const onValueChange = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "등록 실패" } }), {
      status: 500, headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CreditCardSelect, {
      id: "card", creditCards: [card], value: card, onValueChange,
    }));
    openCards();
    fireEvent.click(screen.getByRole("option", { name: "Z work Edition2" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("청구 마감일"), { target: { value: "25" } });
    fireEvent.change(within(dialog).getByLabelText("결제일"), { target: { value: "14" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "등록" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(dialog).toBeInTheDocument();
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.getByRole("combobox")).toHaveTextContent(card.name);
    await waitFor(() => expect(screen.getByRole("combobox")).toHaveFocus());
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
