/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement, type ComponentProps, type ReactNode } from "react";

import { LedgerDashboard } from "@/components/ledger-dashboard";
import {
  EMPTY_LEDGER_STATE,
  type LedgerEntry,
} from "@/modules/ledger/domain";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/components/page-header", () => ({
  PageHeader: ({ actions }: { actions?: ReactNode }) => createElement("div", null, actions),
}));

vi.mock("@/components/ledger-import-dialog", () => ({
  LedgerImportDialog: () => null,
}));

vi.mock("@/components/ledger-settings-dialog", () => ({
  LedgerSettingsDialog: () => null,
}));

vi.mock("@/components/intent-prefetch-link", () => ({
  IntentPrefetchLink: ({ href, children, ...props }: ComponentProps<"a">) =>
    createElement("a", { ...props, href }, children),
}));

vi.mock("@/components/pending-link-indicator", () => ({
  PendingLinkIndicator: () => null,
}));

const entry: LedgerEntry = {
  id: "ledger-entry-1",
  title: "테스트 원장 항목",
  amount: 35_000,
  kind: "expense",
  cadence: "variable",
  category: "개인 생활비",
  date: "2026-07-20",
  repeat: "none",
  account: "테스트 카드",
  settled: false,
  aggregationStatus: "included",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("LedgerDashboard row actions", () => {
  it("edits the source transaction after reconciliation and the full purchase amount for installments", async () => {
    vi.stubGlobal("ResizeObserver", class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    const actual: LedgerEntry = { ...entry, paymentMethod: "bank-account", settled: true };
    const scheduled: LedgerEntry = { ...actual, id: "fixed", date: "2026-01-20", repeat: "monthly", occurrenceDay: 20, cadence: "fixed" };
    const installment: LedgerEntry = { ...entry, id: "installment", title: "할부 원본", amount: 120_000, installment: { totalAmount: 120_000, totalMonths: 3 } };
    render(createElement(LedgerDashboard, {
      state: { ...EMPTY_LEDGER_STATE, entries: [scheduled, actual, installment] },
      selectedMonth: "2026-08", periodStart: "2026-07-14", periodEnd: "2026-08-13", today: "2026-07-22",
    }));
    expect(screen.getAllByText("반복 연결")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `${actual.title} 수정 화면 열기` }));
    const actualDialog = await screen.findByRole("dialog");
    expect(within(actualDialog).getByLabelText("고정/변동")).toHaveTextContent("변동");
    fireEvent.click(within(actualDialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: `${installment.title} 수정 화면 열기` }));
    expect(within(await screen.findByRole("dialog")).getByLabelText("금액")).toHaveValue("120,000");
  });

  it("opens the same editor from the row body and edit icon", async () => {
    vi.stubGlobal("ResizeObserver", class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    render(createElement(LedgerDashboard, {
      state: { ...EMPTY_LEDGER_STATE, entries: [entry] },
      selectedMonth: "2026-08",
      periodStart: "2026-07-14",
      periodEnd: "2026-08-13",
      today: "2026-07-22",
    }));

    const rowBody = screen.getByRole("button", {
      name: `${entry.title} 수정 화면 열기`,
    });
    const editButton = screen.getByRole("button", {
      name: `${entry.title} 수정`,
    });
    const bulkCheckbox = screen.getByRole("checkbox", {
      name: `${entry.title} 일괄 선택`,
    });

    expect(rowBody).toHaveClass("cursor-pointer");
    expect(editButton).toHaveClass("cursor-pointer");
    expect(bulkCheckbox).toHaveClass("cursor-pointer");

    fireEvent.click(rowBody);
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "원장 항목 수정" }))
      .toBeInTheDocument();
    expect(within(dialog).getByLabelText("항목명")).toHaveValue(entry.title);

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(editButton);
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("항목명")).toHaveValue(entry.title);
  }, 10_000);
});


describe("ledger bulk preservation and period navigation", () => {
  it("previews only explicitly chosen fields and sends no defaults for kept values", async () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ updatedCount: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerDashboard, { state: { ...EMPTY_LEDGER_STATE, entries: [{ ...entry, aggregationStatus: "review" }] }, selectedMonth: "2026-08", periodStart: "2026-07-14", periodEnd: "2026-08-13", today: "2026-07-22" }));
    fireEvent.click(screen.getByRole("checkbox", { name: `${entry.title} 일괄 선택` }));
    expect(screen.getByRole("button", { name: "일괄 적용" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "일괄 카테고리" })).toHaveTextContent("카테고리 유지");
    expect(screen.getByRole("combobox", { name: "일괄 집계" })).toHaveTextContent("집계 상태 유지");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "일괄 결제수단" }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "현금" }));
    fireEvent.click(screen.getByRole("button", { name: "일괄 적용" }));
    const dialog = screen.getByRole("dialog", { name: "일괄 변경 확인" });
    expect(within(dialog).getAllByText("기존 값 유지")).toHaveLength(2);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "1개 변경 확정" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ ids: [entry.id], patch: { paymentMethod: "cash" } });
  });

  it("opens the exact selected-period expenses rather than the accounting month's records", () => {
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
    const old = { ...entry, id: "older", title: "지난 기간 지출", date: "2026-03-20" };
    render(createElement(LedgerDashboard, { state: { ...EMPTY_LEDGER_STATE, entries: [entry, old] }, selectedMonth: "2026-08", periodStart: "2026-03-01", periodEnd: "2026-03-31", today: "2026-07-22" }));
    expect(screen.queryByRole("button", { name: "지난 기간 지출 수정 화면 열기" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "선택 기간 지출 거래 보기" }));
    expect(screen.getByRole("button", { name: "지난 기간 지출 수정 화면 열기" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `${entry.title} 수정 화면 열기` })).not.toBeInTheDocument();
  });
});
