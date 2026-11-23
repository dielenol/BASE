/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LedgerRecurringReviewCard } from "@/components/ledger-recurring-review-card";
import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast }));

const scheduled: LedgerEntry = {
  id: "recurring-management-fee",
  title: "관리비",
  amount: 300_000,
  kind: "expense",
  cadence: "fixed",
  category: "공용 고정지출",
  date: "2026-01-28",
  occurrenceDay: 28,
  repeat: "monthly",
  account: "생활비 계좌",
  paymentMethod: "bank-account",
  settled: true,
};

const actual: LedgerEntry = {
  ...scheduled,
  id: "actual-management-fee",
  title: "아파트 관리비 출금",
  amount: 318_340,
  date: "2026-08-26",
  occurrenceDay: null,
  repeat: "none",
  cadence: "variable",
  source: "kb-bank",
};

function renderCard(entries: LedgerEntry[]) {
  return render(createElement(LedgerRecurringReviewCard, {
    state: { ...EMPTY_LEDGER_STATE, entries },
    startDate: "2026-08-14",
    endDate: "2026-09-13",
  }));
}

function successResponse() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("LedgerRecurringReviewCard", () => {
  it("posts the contractual identity while displaying the rolled loan date", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    const loan: LedgerEntry = { ...scheduled, category: "대출", date: "2026-08-15", occurrenceDay: 15,
      loan: { loanKind: "amortized", repaymentMethod: "equal-principal", principalAmount: 900_000,
        annualInterestRate: 0, totalPaymentMonths: 3, monthlyPaymentAmount: 300_000, paymentDay: 15 } };
    renderCard([loan, { ...actual, date: "2026-08-18", amount: 310_000 }]);
    expect(screen.getByText("기준 8월 15일(토) · 휴일 조정")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /실제 거래로 연결$/ }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
      recurringEntryId: scheduled.id, occurrenceDate: "2026-08-15", decision: "matched",
    });
  });

  it("shows the scheduled and actual details and posts the selected occurrence IDs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, actual]);

    expect(screen.getByText("관리비")).toBeInTheDocument();
    expect(screen.getByText("아파트 관리비 출금")).toBeInTheDocument();
    expect(screen.getByText("2026-08-28")).toBeInTheDocument();
    expect(screen.getByText("2026-08-26")).toBeInTheDocument();
    expect(screen.getByText("₩300,000")).toBeInTheDocument();
    expect(screen.getByText("₩318,340")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /실제 거래로 연결$/ }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/ledger/recurring-links");
    expect(request.method).toBe("POST");
    expect(request.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(String(request.body))).toEqual({
      actualEntryId: "actual-management-fee",
      recurringEntryId: "recurring-management-fee",
      occurrenceDate: "2026-08-28",
      decision: "matched",
    });
    expect(toast.success).toHaveBeenCalledWith("실제 거래를 연결했습니다.");
  });

  it("records the decision to keep a candidate as a separate transaction", async () => {
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, actual]);

    fireEvent.click(screen.getByRole("button", { name: /별도 거래$/ }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      actualEntryId: actual.id,
      recurringEntryId: scheduled.id,
      occurrenceDate: "2026-08-28",
      decision: "separate",
    });
    expect(toast.success).toHaveBeenCalledWith("별도 거래로 구분했습니다.");
  });

  it("disables all decisions while saving and preserves the candidate after a failed request", async () => {
    let resolveRequest!: (response: Response) => void;
    const fetchMock = vi.fn().mockReturnValue(new Promise<Response>((resolve) => { resolveRequest = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, actual]);

    fireEvent.click(screen.getByRole("button", { name: /실제 거래로 연결$/ }));

    expect(screen.getByRole("status")).toHaveTextContent("연결 정보를 저장 중입니다.");
    screen.getAllByRole("button").forEach((button) => expect(button).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: /별도 거래$/ }));
    expect(fetchMock).toHaveBeenCalledOnce();
    resolveRequest(new Response(JSON.stringify({ message: "거래 정보가 변경되었습니다." }), {
      status: 409,
      headers: { "content-type": "application/json" },
    }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("거래 정보가 변경되었습니다."));
    expect(refresh).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("₩318,340")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /실제 거래로 연결$/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /별도 거래$/ })).toBeEnabled();
  });

  it("separates an automatic match so that it will not immediately match again", async () => {
    const exactActual = { ...actual, title: scheduled.title, amount: scheduled.amount, date: "2026-08-28" };
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, exactActual]);

    expect(screen.getByText("자동 연결")).toBeInTheDocument();
    expect(screen.getByText(/연결된 항목은 실제 거래 금액만 합산/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /연결 해제$/ }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      actualEntryId: actual.id,
      recurringEntryId: scheduled.id,
      occurrenceDate: "2026-08-28",
      decision: "separate",
    });
  });

  it.each([false, true])("separates a manual match even when the actual values match exactly: %s", async (exact) => {
    const confirmedActual: LedgerEntry = {
      ...actual,
      ...(exact ? { title: scheduled.title, amount: scheduled.amount, date: "2026-08-28" } : {}),
      recurringDecision: "matched",
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
    };
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, confirmedActual]);

    expect(screen.getByText("확인 연결")).toBeInTheDocument();
    expect(screen.getAllByText(exact ? "₩300,000" : "₩318,340").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /연결 해제$/ }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      actualEntryId: actual.id,
      recurringEntryId: scheduled.id,
      occurrenceDate: "2026-08-28",
      decision: "separate",
    });
    expect(toast.success).toHaveBeenCalledWith("별도 거래로 구분했습니다.");
  });

  it("keeps separated details visible and clears the decision when asked to review again", async () => {
    const separatedActual: LedgerEntry = {
      ...actual,
      recurringDecision: "separate",
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
    };
    const fetchMock = vi.fn().mockResolvedValue(successResponse());
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, separatedActual]);

    expect(screen.getByRole("heading", { name: "별도 거래로 둔 항목 1건" })).toBeInTheDocument();
    expect(screen.getByText("관리비")).toBeInTheDocument();
    expect(screen.getByText("아파트 관리비 출금")).toBeInTheDocument();
    expect(screen.getByText("2026-08-28")).toBeInTheDocument();
    expect(screen.getByText("2026-08-26")).toBeInTheDocument();
    expect(screen.getByText("₩300,000")).toBeInTheDocument();
    expect(screen.getByText("₩318,340")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /실제 거래로 연결$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /다시 검토$/ }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/ledger/recurring-links");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({
      actualEntryId: actual.id,
      recurringEntryId: scheduled.id,
      occurrenceDate: "2026-08-28",
      decision: "clear",
    });
    expect(toast.success).toHaveBeenCalledWith("별도 거래 구분을 해제했습니다.");
  });

  it("preserves a separated row when restoring it for review fails", async () => {
    const separatedActual: LedgerEntry = {
      ...actual,
      recurringDecision: "separate",
      recurringEntryId: scheduled.id,
      recurringOccurrenceDate: "2026-08-28",
    };
    let resolveRequest!: (response: Response) => void;
    const fetchMock = vi.fn().mockReturnValue(new Promise<Response>((resolve) => { resolveRequest = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    renderCard([scheduled, separatedActual]);

    fireEvent.click(screen.getByRole("button", { name: /다시 검토$/ }));

    expect(screen.getByRole("button", { name: /다시 검토$/ })).toBeDisabled();
    resolveRequest(new Response(JSON.stringify({ message: "연결이 변경되었습니다." }), {
      status: 409,
      headers: { "content-type": "application/json" },
    }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("연결이 변경되었습니다."));
    expect(refresh).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "별도 거래로 둔 항목 1건" })).toBeInTheDocument();
    expect(screen.getByText("₩318,340")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /다시 검토$/ })).toBeEnabled();
  });

  it("identifies each candidate independently in button labels", () => {
    renderCard([scheduled, actual, { ...actual, id: "second-actual", title: "다른 관리비 후보", amount: 310_000 }]);

    const buttons = screen.getAllByRole("button", { name: /실제 거래로 연결$/ });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAccessibleName(/후보 1, 아파트 관리비 출금/);
    expect(buttons[1]).toHaveAccessibleName(/후보 2, 다른 관리비 후보/);
  });

  it("renders nothing when there are no matches, candidates, or separated transactions", () => {
    const { container } = renderCard([scheduled]);
    expect(container).toBeEmptyDOMElement();
  });
});
