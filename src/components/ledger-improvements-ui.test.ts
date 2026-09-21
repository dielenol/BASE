/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LedgerCashflowPlanner } from "@/components/ledger-cashflow-planner";
import { LedgerEntryDialog } from "@/components/ledger-entry-dialog";
import { LedgerSettingsDialog } from "@/components/ledger-settings-dialog";
import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({ refresh: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/page-header", () => ({ PageHeader: ({ actions }: { actions: ReactNode }) => createElement("div", null, actions) }));
vi.mock("@/components/intent-prefetch-link", () => ({ IntentPrefetchLink: ({ href, children, ...props }: ComponentProps<"a">) => createElement("a", { ...props, href }, children) }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const recurring: LedgerEntry = { id: "recurring", title: "고정 구독", amount: 30_000, kind: "expense", cadence: "fixed", category: "개인 고정지출", date: "2026-01-15", repeat: "monthly", occurrenceDay: 15, account: "은행", paymentMethod: "bank-account", settled: false };

describe("ledger history interactions", () => {
  it("sends an occurrence-scoped edit and preserves the original first date", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ replacementId: "replacement" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement<NonNullable<Parameters<typeof LedgerEntryDialog>[0]>>(LedgerEntryDialog, { entry: recurring, occurrenceDate: "2026-09-15", open: true, trigger: null }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("combobox", { name: "변경 범위" })).toHaveTextContent("이번 회차만");
    expect(within(dialog).getByRole("combobox", { name: "반복" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("금액"), { target: { value: "35000" } });
    fireEvent.submit(within(dialog).getByLabelText("금액").closest("form")!);
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/ledger/recurring");
    expect(JSON.parse(request.body)).toMatchObject({ entryId: "recurring", occurrenceDate: "2026-09-15", scope: "once", action: "update", patch: { amount: 35_000, date: "2026-09-15" } });
    expect(recurring.date).toBe("2026-01-15");
  });

  it("loads previous accounting-month budgets into a new month's save payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerSettingsDialog, { state: { ...EMPTY_LEDGER_STATE, monthlyBudgets: { "2026-09": { budgets: { ...EMPTY_LEDGER_STATE.budgets, 기타: 123_000 }, excludedCategories: [] } } }, selectedMonth: "2026-10" }));
    fireEvent.click(screen.getByRole("button", { name: "예산·규칙" }));
    fireEvent.click(screen.getByRole("button", { name: "지난달 예산 복사" }));
    expect(screen.getByLabelText("기타")).toHaveValue("123,000");
    fireEvent.click(screen.getByRole("button", { name: "설정 저장" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ budgetMonth: "2026-10", budgets: { 기타: 123_000 } });
  });

  it("converts a planned payment through the transaction endpoint and shows its history", async () => {
    const item = { id: "plan", date: "2026-09-15", name: "수리 예정", amount: 100_000, kind: "expense" as const, paymentMethod: "bank-account" as const };
    const actual: LedgerEntry = { ...recurring, id: "converted", title: item.name, date: item.date, amount: 95_000, repeat: "none", cadence: "variable", settled: true, category: "기타" };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [{ ...item, memo: null, status: "linked", linkedEntryId: "converted" }], entry: actual }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(LedgerCashflowPlanner, { state: EMPTY_LEDGER_STATE, initialItems: [item], today: "2026-09-14", defaultEndDate: "2026-09-30" }));
    fireEvent.click(screen.getByRole("button", { name: "수리 예정 실제 거래 처리" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "처리 방식" }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "새 실제 거래로 전환" }));
    fireEvent.change(screen.getByLabelText("실제 금액"), { target: { value: "95000" } });
    fireEvent.click(screen.getByRole("button", { name: "거래 전환 확정" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/ledger/available/plan");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: "convert", category: "기타", account: "계좌", date: "2026-09-15", amount: 95_000 });
    expect(screen.queryByRole("button", { name: "수리 예정 실제 거래 처리" })).not.toBeInTheDocument();
    expect(screen.getByText("예정 처리 이력")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "연결 거래 · 수리 예정 · ₩95,000" })).toBeInTheDocument();
  });
});
