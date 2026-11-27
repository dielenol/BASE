/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerCashflowPlanner } from "@/components/ledger-cashflow-planner";
import { getLedgerCashflowSourceId } from "@/modules/ledger/cashflow";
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

// Closing day 31, payment day 14: July charges are billed on 2026-08-14.
const card: CreditCard = { id: "11111111-1111-4111-8111-111111111111", name: "생활비 카드", statementClosingDay: 31, paymentDay: 14 };
const recurring = (id: string, title: string, day: number, patch: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id, title, amount: 100_000, kind: "expense", cadence: "fixed", category: "공용 고정지출", date: `2026-01-${String(day).padStart(2, "0")}`,
  repeat: "monthly", occurrenceDay: day, account: "계좌", settled: false, paymentMethod: "bank-account", aggregationStatus: "included", ...patch,
});
const charge = (id: string, date: string, amount: number): LedgerEntry => ({
  id, title: `사용 ${id}`, amount, kind: "expense", cadence: "variable", category: "개인 생활비", date, repeat: "none",
  account: card.name, settled: true, paymentMethod: "credit-card", creditCardId: card.id, aggregationStatus: "included", source: "hyundai-card",
});
const state: LedgerState = {
  ...EMPTY_LEDGER_STATE, cashReserve: 1_000_000, creditCards: [card],
  entries: [
    recurring("rent", "월세", 10),
    recurring("loan", "대출 이자", 15, { category: "대출" }),
    charge("a", "2026-07-05", 10_000),
    charge("b", "2026-07-06", 20_000),
    { ...charge("gift", "2026-08-20", 50_000), title: "경조사비", account: "계좌", paymentMethod: "bank-account", creditCardId: null, source: "manual", settled: false },
  ],
};

function renderPlanner(defaultEndDate = "2026-08-31") {
  render(createElement(LedgerCashflowPlanner, { state, initialItems: [], today: "2026-08-01", defaultEndDate }));
}
const kind = (name: string) => screen.getByRole("checkbox", { name });
const tableText = () => screen.getByRole("group", { name: "가용현금 계산표" }).textContent ?? "";
const statements = () => document.querySelector<HTMLElement>("[data-cashflow-card-statements]")!;

describe("available-cash options", () => {
  it("switches each kind of ledger occurrence on its own without saving anything", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner();

    for (const name of ["고정 수입·지출", "대출 납입", "카드 사용분", "그 밖의 1회 거래"]) expect(kind(name)).toBeChecked();
    expect(screen.queryByText("원장 일정 포함")).not.toBeInTheDocument();
    expect(screen.queryByText("1회·변동 포함")).not.toBeInTheDocument();
    for (const text of ["월세", "대출 이자", "생활비 카드 결제", "경조사비"]) expect(tableText()).toContain(text);

    fireEvent.click(kind("대출 납입"));
    expect(tableText()).not.toContain("대출 이자");
    for (const text of ["월세", "생활비 카드 결제", "경조사비"]) expect(tableText()).toContain(text);

    fireEvent.click(kind("카드 사용분"));
    expect(tableText()).not.toContain("생활비 카드 결제");
    // The statement list is about what gets saved, so it keeps showing the whole statement.
    expect(within(statements()).getByRole("listitem")).toHaveTextContent("2건 ₩30,000");

    fireEvent.click(kind("고정 수입·지출"));
    fireEvent.click(kind("그 밖의 1회 거래"));
    expect(tableText()).toContain("계산할 예정 항목이 없습니다.");

    fireEvent.click(kind("대출 납입"));
    expect(tableText()).toContain("대출 이자");
    expect(tableText()).not.toContain("월세");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("lists each card statement with its billing period and excludes a whole statement from there", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => new Response(
      JSON.stringify({ exclusions: (JSON.parse(String(init.body)) as { add: string[] }).add }), { status: 200 },
    ));
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner();

    const statement = within(statements()).getByRole("listitem");
    expect(statement).toHaveTextContent("생활비 카드 · 8/14 결제 · 7/1~7/31 사용분 · 2건 ₩30,000");
    expect(statement).not.toHaveTextContent("기간 이후");
    const checkbox = within(statement).getByRole("checkbox");
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    // The same statement in the table follows the list.
    expect(screen.getByRole("checkbox", { name: "2026-08-14 생활비 카드 결제 2건 계산 포함" })).not.toBeChecked();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/ledger/cashflow-exclusions");
    expect(JSON.parse(String(init.body))).toEqual({
      add: [getLedgerCashflowSourceId("a", "2026-07-05"), getLedgerCashflowSourceId("b", "2026-07-06")], remove: [],
    });
  });

  it("marks a statement that is paid after the end date", () => {
    renderPlanner("2026-08-13");

    expect(within(statements()).getByRole("listitem")).toHaveTextContent("생활비 카드 · 8/14 결제 · 7/1~7/31 사용분 · 2건 ₩30,000 기간 이후");
  });

  it("excludes the whole statement even while one of its kinds is hidden from the view", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => new Response(
      JSON.stringify({ exclusions: (JSON.parse(String(init.body)) as { add: string[] }).add }), { status: 200 },
    ));
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner();

    fireEvent.click(kind("카드 사용분"));
    fireEvent.click(within(statements()).getByRole("checkbox"));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      add: [getLedgerCashflowSourceId("a", "2026-07-05"), getLedgerCashflowSourceId("b", "2026-07-06")], remove: [],
    });
    // The hidden charges are still counted as excluded, so the banner does not claim there are none.
    expect(document.querySelector("[data-cashflow-exclusion-summary]")).toHaveTextContent("이 기간의 원장 항목 2건을 계산에서 제외했습니다.");

    fireEvent.click(kind("카드 사용분"));
    expect(screen.getByRole("checkbox", { name: "2026-08-14 생활비 카드 결제 2건 계산 포함" })).not.toBeChecked();
  });

  it("keeps a long list of statements behind a show-more control", () => {
    const subscription = recurring("subscription", "구독", 20, { account: card.name, paymentMethod: "credit-card", creditCardId: card.id });
    render(createElement(LedgerCashflowPlanner, {
      state: { ...state, entries: [...state.entries, subscription] }, initialItems: [], today: "2026-08-01", defaultEndDate: "2027-05-31",
    }));

    // One statement a month: 2026-08-14 through 2027-05-14, plus the one paid after the end date.
    expect(within(statements()).getAllByRole("listitem")).toHaveLength(6);
    const more = within(statements()).getByRole("button", { name: "결제분 5개 더 보기" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(within(statements()).getAllByRole("listitem")).toHaveLength(11);
    expect(within(statements()).getByRole("button", { name: "결제분 접기" })).toHaveAttribute("aria-expanded", "true");
  });

  it("explains an option on hover without changing the adjacent checkbox", async () => {
    renderPlanner();

    const hint = screen.getByRole("button", { name: "그 밖의 1회 거래 도움말" });
    fireEvent.pointerMove(hint, { pointerType: "mouse" });
    await waitFor(() => expect(hint).toHaveAccessibleDescription(/반복되지 않는 현금·계좌 거래/));
    expect(kind("그 밖의 1회 거래")).toBeChecked();
    for (const label of ["시작일", "종료일", "기초 현금", "계산에 넣을 원장 항목", "고정 수입·지출", "대출 납입", "카드 사용분", "카드 결제분"]) {
      expect(screen.getByRole("button", { name: `${label} 도움말` })).toBeInTheDocument();
    }
  });
});
