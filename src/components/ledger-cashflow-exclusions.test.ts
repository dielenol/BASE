/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerCashflowPlanner } from "@/components/ledger-cashflow-planner";
import { applyCashflowExclusionChange, getLedgerCashflowSourceId } from "@/modules/ledger/cashflow";
import { EMPTY_LEDGER_STATE, type CreditCard, type LedgerEntry, type LedgerState } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({ refresh: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/page-header", () => ({ PageHeader: ({ actions }: { actions: ReactNode }) => createElement("div", null, actions) }));
vi.mock("@/components/intent-prefetch-link", () => ({ IntentPrefetchLink: ({ href, children, ...props }: ComponentProps<"a">) => createElement("a", { ...props, href }, children) }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const TODAY = "2026-08-01";
// Closing day 31, payment day 14: the July charges are withdrawn together on 2026-08-14.
const card: CreditCard = { id: "11111111-1111-4111-8111-111111111111", name: "생활비 카드", statementClosingDay: 31, paymentDay: 14 };
const charge = (id: string, date: string, amount: number): LedgerEntry => ({
  id, title: `사용 ${id}`, amount, kind: "expense", cadence: "variable", category: "개인 생활비", date, repeat: "none",
  account: card.name, settled: true, paymentMethod: "credit-card", creditCardId: card.id, aggregationStatus: "included", source: "hyundai-card",
});
const first = getLedgerCashflowSourceId("a", "2026-07-05");
const second = getLedgerCashflowSourceId("b", "2026-07-06");
const ledger = (cashflowExclusions: string[] = []): LedgerState => ({
  ...EMPTY_LEDGER_STATE, cashReserve: 100_000, creditCards: [card], cashflowExclusions,
  entries: [charge("a", "2026-07-05", 10_000), charge("b", "2026-07-06", 20_000)],
});

function renderPlanner(state: LedgerState, defaultEndDate = "2026-08-31") {
  render(createElement(LedgerCashflowPlanner, { state, initialItems: [], today: TODAY, defaultEndDate }));
}

/** Behaves like the route: applies each delta to its own list and answers with the full list. */
function stubServer(state: LedgerState, failFirst = 0) {
  const server = { saved: [...(state.cashflowExclusions ?? [])], failuresLeft: failFirst };
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    if (server.failuresLeft > 0) {
      server.failuresLeft -= 1;
      return new Response(JSON.stringify({ error: "INTERNAL_ERROR" }), { status: 500 });
    }
    server.saved = init.method === "DELETE"
      ? []
      : applyCashflowExclusionChange(server.saved, JSON.parse(String(init.body)) as { add: string[]; remove: string[] }, TODAY);
    return new Response(JSON.stringify({ exclusions: server.saved }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const requests = () => fetchMock.mock.calls.map(([url, init]) => ({
    url, method: init.method, body: init.body ? JSON.parse(String(init.body)) as unknown : undefined,
  }));
  return { server, fetchMock, requests };
}

const metric = (label: string) => document.querySelector<HTMLElement>(`[data-summary-metric="${label}"]`)!;
const banner = () => document.querySelector<HTMLElement>("[data-cashflow-exclusion-summary]");
const statementCheckbox = () => screen.getByRole("checkbox", { name: "2026-08-14 생활비 카드 결제 2건 계산 포함" });

describe("available-cash exclusions", () => {
  it("shows one card statement as a single line and excludes it from the projection in one step", async () => {
    const state = ledger();
    const { server, requests } = stubServer(state);
    renderPlanner(state);

    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(statementCheckbox()).toBeChecked();
    expect(within(metric("카드 결제 예정")).getByText("₩30,000")).toBeInTheDocument();
    expect(within(metric("최종 보유현금")).getByText("₩70,000")).toBeInTheDocument();

    fireEvent.click(statementCheckbox());
    expect(within(metric("카드 결제 예정")).getByText("₩0")).toBeInTheDocument();
    expect(within(metric("최종 보유현금")).getByText("₩100,000")).toBeInTheDocument();
    expect(statementCheckbox()).not.toBeChecked();
    expect(banner()).toHaveTextContent("이 기간의 원장 항목 2건을 계산에서 제외했습니다.");
    // Other screens reuse this projection, so one refresh follows the saved change.
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(requests()).toEqual([{ url: "/api/v1/ledger/cashflow-exclusions", method: "PATCH", body: { add: [first, second], remove: [] } }]);
    expect(server.saved).toEqual([first, second]);
    expect(statementCheckbox()).not.toBeChecked();
  });

  it("includes a single charge again from the expanded statement and reports the partial selection", async () => {
    const state = ledger([first, second]);
    const { requests } = stubServer(state);
    renderPlanner(state);

    const toggle = screen.getByRole("button", { name: "2026-08-14 생활비 카드 결제 내역" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("row")).toHaveLength(4);
    const charges = document.querySelectorAll("[data-cashflow-row][data-cashflow-excluded]");
    expect(charges).toHaveLength(2);
    expect(within(charges[0] as HTMLElement).getByText("계산 제외", { selector: "[data-slot=badge]" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "사용 a 2026-07-05 카드 결제 계산 포함" }));
    expect(statementCheckbox()).toHaveAttribute("aria-checked", "mixed");
    expect(within(metric("카드 결제 예정")).getByText("₩10,000")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-cashflow-row][data-cashflow-excluded]")).toHaveLength(1);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(requests().map((request) => request.body)).toEqual([{ add: [], remove: [first] }]);
  });

  it("lets a statement that is paid after the end date be excluded from available cash", async () => {
    const state = ledger();
    stubServer(state);
    // The range ends the day before the payment, so no row of the range shows these charges.
    renderPlanner(state, "2026-08-13");

    const afterHorizon = document.querySelector<HTMLElement>("[data-cashflow-after-horizon]")!;
    expect(afterHorizon).toHaveTextContent("기간 이후 카드 결제 · 2026-08-13 뒤에 빠져나가는 미결제 카드 ₩30,000입니다.");
    expect(within(metric("최종 가용현금")).getByText("₩70,000")).toBeInTheDocument();
    expect(within(metric("카드 결제 예정")).getByText("₩0")).toBeInTheDocument();

    fireEvent.click(statementCheckbox());
    expect(within(metric("최종 가용현금")).getByText("₩100,000")).toBeInTheDocument();
    expect(banner()).toHaveTextContent("이 기간의 원장 항목 2건을 계산에서 제외했습니다.");
    expect(document.querySelector("[data-cashflow-after-horizon]")).toHaveTextContent("미결제 카드 ₩0입니다.");
    expect(statementCheckbox()).not.toBeChecked();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  });

  it("restores the previous projection when the exclusion cannot be saved", async () => {
    const state = ledger();
    stubServer(state, 1);
    renderPlanner(state);

    fireEvent.click(statementCheckbox());
    expect(within(metric("카드 결제 예정")).getByText("₩0")).toBeInTheDocument();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("제외 설정을 저장하지 못했습니다."));
    expect(within(metric("카드 결제 예정")).getByText("₩30,000")).toBeInTheDocument();
    expect(statementCheckbox()).toBeChecked();
    expect(banner()).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("ends on the server's state when an early save fails while later toggles are still queued", async () => {
    const state = ledger();
    const { server, requests } = stubServer(state, 1);
    renderPlanner(state);

    // Exclude (this save fails), include again, exclude again: all before the first answer.
    fireEvent.click(statementCheckbox());
    fireEvent.click(statementCheckbox());
    fireEvent.click(statementCheckbox());
    expect(statementCheckbox()).not.toBeChecked();

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(requests().map((request) => request.body)).toEqual([
      { add: [first, second], remove: [] },
      { add: [], remove: [first, second] },
      { add: [first, second], remove: [] },
    ]);
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(server.saved).toEqual([first, second]);
    expect(statementCheckbox()).not.toBeChecked();
    expect(within(metric("카드 결제 예정")).getByText("₩0")).toBeInTheDocument();
  });

  it("clears every saved exclusion only after confirmation and returns focus to the table", async () => {
    const outsideRange = getLedgerCashflowSourceId("old", "2026-06-01");
    const state = ledger([first, outsideRange]);
    const { fetchMock, requests } = stubServer(state);
    renderPlanner(state);

    expect(banner()).toHaveTextContent("이 기간의 원장 항목 1건을 계산에서 제외했습니다. 저장된 제외는 모두 2건입니다.");
    fireEvent.click(screen.getByRole("button", { name: "제외 초기화" }));
    const dialog = screen.getByRole("alertdialog", { name: "제외한 항목을 모두 다시 포함할까요?" });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "모두 포함" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(requests()).toEqual([{ url: "/api/v1/ledger/cashflow-exclusions", method: "DELETE", body: undefined }]);
    expect(banner()).toBeNull();
    expect(within(metric("카드 결제 예정")).getByText("₩30,000")).toBeInTheDocument();
    // The banner and its button are gone, so focus must not fall back to the document.
    await waitFor(() => expect(screen.getByRole("group", { name: "가용현금 계산표" })).toHaveFocus());
  });
});
