/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerCardImportLinks } from "@/components/ledger-card-import-links";
import { LedgerCardMonthlyOverview } from "@/components/ledger-card-monthly-overview";
import type { CreditCard, LedgerEntry } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({ refresh: vi.fn(), toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));
const account = "현대카드 9***-****-****-222*";
const card: CreditCard = { id: "45e8dc35-433c-496a-88ef-2ae629ae15c1", name: "생활비 카드", statementClosingDay: 14, paymentDay: 25, monthlyTargetAmount: 100_000 };
const actual: LedgerEntry = { id: "actual", title: "구독", amount: 10_000, date: "2026-09-03", account,
  kind: "expense", category: "개인 고정지출", cadence: "variable", repeat: "none", source: "hyundai-card", settled: true,
  paymentMethod: "credit-card", aggregationStatus: "included" };
const fixed: LedgerEntry = { ...actual, id: "fixed", account: "현대카드", cadence: "fixed", repeat: "monthly", source: "manual", settled: false };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("card linking UI", () => {
  it("keeps a chosen mapping editable after a failed save", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "저장 실패" }), { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerCardImportLinks, { state: { creditCards: [card], entries: [actual] } }));
    const save = screen.getByRole("button", { name: `${account} 연결 저장` });
    expect(save).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("combobox", { name: account }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: card.name }));
    fireEvent.click(save);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(save).toBeEnabled());
    expect(screen.getByRole("combobox", { name: account })).toHaveTextContent(card.name);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ account, creditCardId: card.id });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("groups fixed spending and actual use, then selects fixed entries for a card without changing other fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ updatedCount: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerCardMonthlyOverview, { state: { creditCards: [card], entries: [fixed, { ...actual, creditCardId: card.id }] }, today: "2026-09-14" }));
    const linked = screen.getByRole("region", { name: `${card.name} 월별 요약` });
    expect(within(linked).getByText("₩90,000 남음")).toBeInTheDocument();
    const unlinked = screen.getByRole("region", { name: "카드 미연결 월별 요약" });
    expect(within(unlinked).getByText("연결된 고정 지출 1개")).toBeInTheDocument();
    fireEvent.click(within(unlinked).getByRole("checkbox", { name: "구독 카드 연결 선택" }));
    fireEvent.click(screen.getByRole("button", { name: "선택 항목 카드 연결" }));
    const dialog = screen.getByRole("dialog", { name: "선택 항목 카드 연결" });
    expect(within(dialog).getByRole("button", { name: "카드 연결 저장" })).toBeDisabled();
    fireEvent.keyDown(within(dialog).getByRole("combobox", { name: "연결할 카드" }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: card.name }));
    fireEvent.click(within(dialog).getByRole("button", { name: "카드 연결 저장" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ ids: [fixed.id], patch: { paymentMethod: "credit-card", creditCardId: card.id } });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("clears selection and shows the previous calendar month when changing months", () => {
    render(createElement(LedgerCardMonthlyOverview, { state: { creditCards: [card], entries: [fixed] }, today: "2026-09-14" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "구독 카드 연결 선택" }));
    fireEvent.click(screen.getByRole("button", { name: "카드 지출 이전 달" }));
    expect(screen.getByText(/2026-08-01 ~ 2026-08-31/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "선택 항목 카드 연결" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "구독 카드 연결 선택" })).not.toBeInTheDocument();
  });
});
