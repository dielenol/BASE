/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerScenarioPlanner } from "@/components/ledger-scenario-planner";
import { EMPTY_LEDGER_STATE, type LedgerEntry } from "@/modules/ledger/domain";
import { createDefaultScenarios, createScenarioBaseline } from "@/modules/ledger/scenarios";
import type { ExpenseScenario, ScenarioPageData } from "@/modules/ledger/scenario-types";

const { push, toast } = vi.hoisted(() => ({ push: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/page-header", () => ({ PageHeader: ({ actions }: { actions: ReactNode }) => createElement("div", null, actions) }));

const today = "2026-07-14";
const baselineToken = "baseline-token-fixture";
const revisionToken = "c21c54d6-5192-4e16-95d7-bf1dafc44e9f";
const recurring: LedgerEntry = { id: "subscription", title: "정기 구독", amount: 30_000, kind: "expense",
  cadence: "fixed", category: "개인 고정지출", date: "2026-01-15", occurrenceDay: 15,
  repeat: "monthly", account: "은행", paymentMethod: "bank-account", settled: false };
function pageData(scenarios: ExpenseScenario[] | null = null): ScenarioPageData {
  const baseline = createScenarioBaseline({ ...structuredClone(EMPTY_LEDGER_STATE), entries: [structuredClone(recurring)], cashReserve: 100_000 }, [], today);
  return { currentBaseline: baseline, currentBaselineToken: baselineToken, workspace: scenarios === null ? null : {
    baseline, scenarios: structuredClone(scenarios), revision: 4, revisionToken, updatedAt: `${today}T00:00:00.000Z`,
  } };
}
function renderPlanner(data = pageData()) {
  return render(createElement(LedgerScenarioPlanner, { initialData: data, today }));
}
function changeMode(name: "금액 변경" | "해지 가정" | "현재 유지") {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "정기 구독 변경 방식" }), { key: "ArrowDown" });
  fireEvent.click(screen.getByRole("option", { name }));
}
function chooseTab(name: string) {
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
}
function scenarioMetric(id: string, label: string) {
  const card = document.querySelector(`[data-scenario-result="${id}"]`)!;
  return within(card as HTMLElement).getByText(label).parentElement!;
}
function jsonResponse(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("LedgerScenarioPlanner", () => {
  it("keeps unsaved edits when cancelling an internal link and discards only after confirmation", () => {
    render(createElement("div", null,
      createElement("a", { href: "/ledger/recurring?view=fixed#upcoming" }, "고정 항목"),
      createElement(LedgerScenarioPlanner, { initialData: pageData(createDefaultScenarios()), today })));
    fireEvent.change(screen.getByLabelText("절감안 이름"), { target: { value: "유지할 로컬 변경" } });
    const link = screen.getByRole("link", { name: "고정 항목" });
    expect(fireEvent.click(link)).toBe(false);
    expect(screen.getByRole("alertdialog")).toHaveTextContent("저장하지 않은 변경을 버릴까요?");
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByLabelText("절감안 이름")).toHaveValue("유지할 로컬 변경");
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(link);
    fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));
    expect(push).toHaveBeenCalledExactlyOnceWith("/ledger/recurring?view=fixed#upcoming");
  });

  it("recalculates amount reductions and cancellation while preserving the current baseline", () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    renderPlanner();
    changeMode("금액 변경");
    fireEvent.change(screen.getByLabelText("정기 구독 가정 금액"), { target: { value: "20000" } });
    expect(scenarioMetric("scenario-a", "12개월 예상 절감액")).toHaveTextContent("+₩120,000");
    expect(scenarioMetric("baseline", "12개월 예상 절감액")).toHaveTextContent("₩0");
    changeMode("해지 가정");
    expect(screen.getByLabelText("정기 구독 가정 금액")).toBeDisabled();
    expect(scenarioMetric("scenario-a", "12개월 예상 절감액")).toHaveTextContent("+₩360,000");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves only the scenario workspace and sends optimistic revision with its assumptions", async () => {
    const data = pageData(createDefaultScenarios());
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return jsonResponse({ currentBaseline: data.currentBaseline, currentBaselineToken: baselineToken,
        workspace: { ...data.workspace, scenarios: body.scenarios, revision: 5 } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner(data);
    changeMode("금액 변경");
    fireEvent.change(screen.getByLabelText("정기 구독 가정 금액"), { target: { value: "15000" } });
    fireEvent.click(screen.getByRole("button", { name: "비교안 저장" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/ledger/scenarios");
    expect(request.method).toBe("PUT");
    expect(JSON.parse(String(request.body))).toMatchObject({ expectedRevision: 4,
      expectedRevisionToken: revisionToken, expectedBaselineToken: baselineToken, refreshBaseline: false,
      scenarios: [{ id: "scenario-a", overrides: [{ entryId: "subscription", amount: 15_000, effectiveDate: today }] },
        { id: "scenario-b", overrides: [] }] });
    expect(screen.getByRole("button", { name: "비교안 저장" })).toBeDisabled();
    expect(screen.getByLabelText("정기 구독 가정 금액")).toHaveValue("15,000");
  });

  it("resets a changed amount when returning to keep and submits the displayed original amount", async () => {
    const data = pageData();
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return jsonResponse({ currentBaseline: data.currentBaseline, currentBaselineToken: baselineToken,
        workspace: { baseline: data.currentBaseline, scenarios: body.scenarios, revision: 1,
          revisionToken, updatedAt: `${today}T00:00:00.000Z` } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner(data);
    changeMode("금액 변경");
    fireEvent.change(screen.getByLabelText("정기 구독 가정 금액"), { target: { value: "20000" } });
    expect(scenarioMetric("scenario-a", "12개월 예상 절감액")).toHaveTextContent("+₩120,000");
    changeMode("현재 유지");
    expect(screen.getByLabelText("정기 구독 가정 금액")).toHaveValue("30,000");
    changeMode("금액 변경");
    expect(screen.getByLabelText("정기 구독 가정 금액")).toHaveValue("30,000");
    expect(scenarioMetric("scenario-a", "12개월 예상 절감액")).toHaveTextContent("₩0");
    fireEvent.click(screen.getByRole("button", { name: "비교안 저장" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
      expectedRevision: null, expectedRevisionToken: null, expectedBaselineToken: baselineToken,
      scenarios: [{ id: "scenario-a", overrides: [{ entryId: "subscription", amount: 30_000, effectiveDate: today }] },
        { id: "scenario-b", overrides: [] }],
    });
  });

  it("retains the first-save draft when the server reports the captured baseline has changed", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "SCENARIO_BASELINE_CONFLICT",
      message: "계산 기준 원장이 변경되었습니다. 최신 원장으로 다시 비교해주세요." }, 409));
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner();
    changeMode("금액 변경");
    fireEvent.change(screen.getByLabelText("정기 구독 가정 금액"), { target: { value: "20000" } });
    fireEvent.click(screen.getByRole("button", { name: "비교안 저장" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("계산 기준 원장이 변경되었습니다."));
    expect(screen.getByLabelText("정기 구독 가정 금액")).toHaveValue("20,000");
    expect(screen.queryByRole("button", { name: "저장된 비교안 다시 불러오기" })).not.toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
      expectedRevision: null, expectedRevisionToken: null, expectedBaselineToken: baselineToken,
    });
  });

  it("retains the name and amount draft after a failed save and lets the user retry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ error: "INTERNAL_ERROR" }, 500));
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner();
    fireEvent.change(screen.getByLabelText("절감안 이름"), { target: { value: "실패 후 유지할 안" } });
    changeMode("금액 변경");
    fireEvent.change(screen.getByLabelText("정기 구독 가정 금액"), { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "비교안 저장" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("시나리오를 저장하지 못했습니다."));
    expect(screen.getByLabelText("절감안 이름")).toHaveValue("실패 후 유지할 안");
    expect(screen.getByLabelText("정기 구독 가정 금액")).toHaveValue("12,345");
    expect(screen.getByRole("button", { name: "비교안 저장" })).toBeEnabled();
  });

  it("requires discarding local edits before reloading a conflicting saved revision", async () => {
    const data = pageData(createDefaultScenarios());
    const reloaded = pageData([{ id: "remote", name: "다른 화면에서 저장한 안", overrides: [] }]);
    reloaded.workspace!.revision = 5;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ error: "SCENARIO_REVISION_CONFLICT", message: "다른 화면에서 비교가 변경되었습니다." }, 409))
      .mockResolvedValueOnce(jsonResponse(reloaded));
    vi.stubGlobal("fetch", fetchMock);
    renderPlanner(data);
    fireEvent.change(screen.getByLabelText("절감안 이름"), { target: { value: "로컬 변경" } });
    fireEvent.click(screen.getByRole("button", { name: "비교안 저장" }));
    fireEvent.click(await screen.findByRole("button", { name: "저장된 비교안 다시 불러오기" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("저장하지 않은 변경을 버릴까요?");
    expect(fetchMock).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));
    await waitFor(() => expect(screen.getByLabelText("절감안 이름")).toHaveValue("다른 화면에서 저장한 안"));
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/ledger/scenarios");
    expect(fetchMock.mock.calls[1][1]).toBeUndefined();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "비교안 저장" })).toBeDisabled();
  });

  it("selects the current baseline when the saved workspace contains no alternatives", () => {
    renderPlanner(pageData([]));
    expect(screen.getByRole("tab", { name: "현재 유지" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByLabelText("절감안 이름")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "절감안 추가" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "비교안 저장" })).toBeDisabled();
  });

  it.each(["", "2147483648"])("preserves invalid amount %s and prevents saving", (amount) => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    renderPlanner();
    changeMode("금액 변경");
    fireEvent.change(screen.getByLabelText("정기 구독 가정 금액"), { target: { value: amount } });
    expect(screen.getByLabelText("정기 구독 가정 금액")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "비교안 저장" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "최신 원장으로 다시 비교" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "비교안 저장" }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("copies assumptions to the second named alternative only after confirmation", () => {
    renderPlanner();
    changeMode("해지 가정");
    fireEvent.click(screen.getByRole("button", { name: "다른 안으로 복사" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("다른 안의 가정을 바꿀까요?");
    fireEvent.click(screen.getByRole("button", { name: "가정 복사" }));
    expect(screen.getByLabelText("절감안 이름")).toHaveValue("절감안 B");
    expect(screen.getByRole("combobox", { name: "정기 구독 변경 방식" })).toHaveTextContent("해지 가정");
    expect(scenarioMetric("scenario-b", "12개월 예상 절감액")).toHaveTextContent("+₩360,000");
    chooseTab("절감안 A");
    expect(screen.getByLabelText("절감안 이름")).toHaveValue("절감안 A");
  });

  it("deletes and recreates an alternative without changing the remaining assumptions", () => {
    renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "이 절감안 삭제" }));
    expect(screen.queryByRole("tab", { name: "절감안 A" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "현재 유지" })).toHaveAttribute("aria-selected", "true");
    chooseTab("절감안 B");
    changeMode("해지 가정");
    fireEvent.click(screen.getByRole("button", { name: "다른 안으로 복사" }));
    expect(screen.getByLabelText("절감안 이름")).toHaveValue("절감안 B 복사");
    expect(screen.getByRole("combobox", { name: "정기 구독 변경 방식" })).toHaveTextContent("해지 가정");
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });
});
