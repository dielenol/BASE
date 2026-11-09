/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LedgerMonthlyReports } from "@/components/ledger-monthly-reports";
import { createDefaultReport } from "@/modules/ledger/report-domain";
import { forgetReportDraft, rememberReportDraft } from "@/modules/ledger/report-drafts";
import type { MonthlyLedgerReport, MonthlyLedgerReportContent } from "@/modules/ledger/report-types";

const { push, toast, downloadReportImage, downloadReportSpreadsheet, copyReportText } = vi.hoisted(() => ({
  push: vi.fn(), toast: { success: vi.fn(), error: vi.fn() }, downloadReportImage: vi.fn(), downloadReportSpreadsheet: vi.fn(), copyReportText: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/page-header", () => ({ PageHeader: ({ actions }: { actions: ReactNode }) => createElement("div", null, actions) }));
vi.mock("@/modules/ledger/report-export", () => ({ downloadReportImage, downloadReportSpreadsheet, copyReportText }));
const today = "2026-11-09";
const token = "d253f014-8c90-4d3d-9fb8-8c611719b668";
function compactReport(month = "2026-11"): MonthlyLedgerReportContent {
  const report = createDefaultReport(month);
  return { ...report, rows: report.rows.slice(0, 1) };
}
function persisted(content: MonthlyLedgerReportContent = compactReport()): MonthlyLedgerReport {
  return { ...content, revision: 2, revisionToken: token, updatedAt: `${today}T00:00:00.000Z` };
}
function renderReports(reports: MonthlyLedgerReport[] = [persisted()]) {
  return render(createElement(LedgerMonthlyReports, { initialData: { reports }, today, userId: "test-owner" }));
}
function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}
function preview() { fireEvent.mouseDown(screen.getByRole("tab", { name: "공유 미리보기" }), { button: 0, ctrlKey: false }); }

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); forgetReportDraft("test-owner"); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("LedgerMonthlyReports", () => {
  it("restores unsaved input after a route remount with its original revision and clears it after saving", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => jsonResponse({ report: persisted(JSON.parse(String(init.body)).report) }));
    vi.stubGlobal("fetch", fetchMock);
    const original = compactReport();
    const first = renderReports([persisted(original)]);
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "이동 전 입력" } });
    fireEvent.change(screen.getByLabelText("1번 금액"), { target: { value: "" } });
    first.unmount();
    const second = renderReports([{ ...persisted(original), revision: 3, revisionToken: "c61accdb-11d3-43af-8547-d518cad9d73d" }]);
    expect(screen.getByLabelText("1번 상세내역")).toHaveValue("이동 전 입력");
    expect(screen.getByLabelText("1번 금액")).toHaveValue("");
    expect(screen.getByText("작성 중이던 내용을 복원했습니다")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("1번 금액"), { target: { value: "1200" } });
    fireEvent.click(screen.getByRole("button", { name: "작성 내용 저장" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ expectedRevision: 2, expectedRevisionToken: token });
    second.unmount();
    renderReports([persisted(original)]);
    expect(screen.getByLabelText("1번 상세내역")).toHaveValue("");
    expect(screen.queryByText("작성 중이던 내용을 복원했습니다")).not.toBeInTheDocument();
  });

  it("keeps the restored notice dismissed when editing again after a successful save", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => jsonResponse({ report: persisted(JSON.parse(String(init.body)).report) })));
    const reports = [persisted(compactReport())];
    const first = renderReports(reports);
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "복원할 초안" } });
    first.unmount();
    renderReports(reports);
    expect(screen.getByText("작성 중이던 내용을 복원했습니다")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "작성 내용 저장" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "저장 후 새 편집" } });
    expect(screen.queryByText("작성 중이던 내용을 복원했습니다")).not.toBeInTheDocument();
  });

  it("dismisses the restored notice when the draft is discarded before editing another month", () => {
    const reports = [persisted(compactReport()), persisted(compactReport("2026-10"))];
    const first = renderReports(reports);
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "복원할 초안" } });
    first.unmount();
    renderReports(reports);
    expect(screen.getByText("작성 중이던 내용을 복원했습니다")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "이전 달" }));
    fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "다른 달의 새 편집" } });
    expect(screen.queryByText("작성 중이던 내용을 복원했습니다")).not.toBeInTheDocument();
  });

  it("keeps temporary report drafts scoped to the signed-in account", () => {
    const first = renderReports();
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "계정별 비공개 초안" } });
    first.unmount();
    const other = render(createElement(LedgerMonthlyReports, { initialData: { reports: [persisted()] }, today, userId: "other-owner" }));
    expect(screen.getByLabelText("1번 상세내역")).toHaveValue("");
    other.unmount();
    renderReports();
    expect(screen.getByLabelText("1번 상세내역")).toHaveValue("계정별 비공개 초안");
  });

  it("starts an independent new report at zero with all 15 default categories", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderReports([]);
    expect(screen.getByLabelText("급여 (원)")).toHaveValue("0");
    expect(screen.getByLabelText("15번 항목")).toHaveValue("기타");
    expect(screen.getByLabelText("15번 금액")).toHaveValue("0");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("saves only the selected unsaved monthly report with a null first-save revision", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return jsonResponse({ report: persisted(body.report) });
    });
    vi.stubGlobal("fetch", fetchMock);
    rememberReportDraft("test-owner", { reports: [], selectedMonth: "2026-11", draft: compactReport(), amountDrafts: {}, statusReset: false });
    renderReports([]);
    expect(screen.getByLabelText("급여 (원)")).toHaveValue("0");
    fireEvent.change(screen.getByLabelText("급여 (원)"), { target: { value: "3000000" } });
    fireEvent.change(screen.getByLabelText("1번 금액"), { target: { value: "450000" } });
    fireEvent.click(screen.getByRole("button", { name: "장부 저장" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("월별 공유 장부를 저장했습니다."));
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/ledger/reports");
    expect(JSON.parse(String(request.body))).toMatchObject({ expectedRevision: null, expectedRevisionToken: null,
      report: { month: "2026-11", periodStart: "2026-11-14", periodEnd: "2026-12-13", salary: 3000000, rows: expect.arrayContaining([expect.objectContaining({ amount: 450000 })]), settledOn: null, sharedOn: null } });
    expect(screen.getByRole("button", { name: "장부 저장" })).toBeDisabled();
    expect(screen.getByLabelText("급여 (원)")).toHaveValue("3,000,000");
  });

  it("preserves input after failed save and keeps the selected month until discard is confirmed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 500)));
    renderReports([persisted(), persisted(compactReport("2026-10"))]);
    fireEvent.change(screen.getByLabelText("1번 상세내역"), { target: { value: "유지할 작성 내용" } });
    fireEvent.click(screen.getByRole("button", { name: "장부 저장" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("공유 장부를 저장하지 못했습니다."));
    fireEvent.click(screen.getByRole("button", { name: "이전 달" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("저장하지 않은 변경을 버릴까요?");
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByLabelText("1번 상세내역")).toHaveValue("유지할 작성 내용");
    fireEvent.click(screen.getByRole("button", { name: "이전 달" }));
    fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));
    expect(screen.getByRole("heading", { name: "2026년 10월 장부" })).toBeInTheDocument();
    expect(screen.getByLabelText("1번 상세내역")).toHaveValue("");
  });

  it("retains draft when confirmed year navigation fails to load", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    renderReports();
    fireEvent.change(screen.getByLabelText("급여 (원)"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "이전 연도" }));
    fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("네트워크 연결"));
    expect(screen.getByRole("heading", { name: "2026년 11월 장부" })).toBeInTheDocument();
    expect(screen.getByLabelText("급여 (원)")).toHaveValue("123,456");
  });

  it("clears both completion dates on content edits and allows independent manual rechecks", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => jsonResponse({ report: persisted(JSON.parse(String(init.body)).report) }));
    vi.stubGlobal("fetch", fetchMock);
    renderReports([persisted({ ...compactReport(), settledOn: "2026-11-05", sharedOn: "2026-11-06" })]);
    expect(screen.getByRole("checkbox", { name: "정산 완료" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("1번 금액"), { target: { value: "10000" } });
    expect(screen.getByRole("checkbox", { name: "정산 완료" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "공유 완료" })).not.toBeChecked();
    expect(screen.getByText("장부 내용이 바뀌어 정산·공유 완료 표시를 해제했습니다. 확인한 뒤 다시 체크할 수 있습니다.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "정산 완료" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "공유 완료" }));
    expect(screen.getByRole("checkbox", { name: "정산 완료" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "장부 저장" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({ expectedRevision: 2, expectedRevisionToken: token, report: { settledOn: today, sharedOn: today } });
  });

  it("exports displayed draft without marking shared or saving a report", async () => {
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    renderReports();
    fireEvent.change(screen.getByLabelText("급여 (원)"), { target: { value: "2222222" } });
    preview();
    fireEvent.click(screen.getByRole("button", { name: "PNG 저장" }));
    await waitFor(() => expect(downloadReportImage).toHaveBeenCalledOnce());
    expect(downloadReportImage).toHaveBeenCalledWith(expect.objectContaining({ salary: 2222222, sharedOn: null }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Excel 저장" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Excel 저장" }));
    await waitFor(() => expect(downloadReportSpreadsheet).toHaveBeenCalledOnce());
    await waitFor(() => expect(screen.getByRole("button", { name: "텍스트 복사" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "텍스트 복사" }));
    await waitFor(() => expect(copyReportText).toHaveBeenCalledOnce());
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "장부 작성" }), { button: 0, ctrlKey: false });
    expect(screen.getByRole("checkbox", { name: "공유 완료" })).not.toBeChecked();
  });

  it("retains conflict draft until confirmed reload succeeds", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({}, 409)).mockResolvedValueOnce(jsonResponse({ reports: [persisted({ ...compactReport(), salary: 7000000 })] }));
    vi.stubGlobal("fetch", fetchMock);
    renderReports([persisted()]);
    fireEvent.change(screen.getByLabelText("급여 (원)"), { target: { value: "3000000" } });
    fireEvent.click(screen.getByRole("button", { name: "장부 저장" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("다른 화면에서"));
    expect(screen.getByLabelText("급여 (원)")).toHaveValue("3,000,000");
    fireEvent.click(screen.getByRole("button", { name: "저장된 장부 다시 불러오기" }));
    expect(fetchMock).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));
    await waitFor(() => expect(screen.getByLabelText("급여 (원)")).toHaveValue("7,000,000"));
  });

  it("guards dirty drafts on internal links and blocks invalid amount exports", () => {
    render(createElement("div", null, createElement("a", { href: "/ledger/recurring?view=fixed" }, "고정 항목"), createElement(LedgerMonthlyReports, { initialData: { reports: [persisted()] }, today, userId: "test-owner" })));
    fireEvent.change(screen.getByLabelText("1번 금액"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: "장부 저장" })).toBeDisabled();
    expect(fireEvent.click(screen.getByRole("link", { name: "고정 항목" }))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(push).not.toHaveBeenCalled();
    preview();
    expect(screen.getByRole("button", { name: "PNG 저장" })).toBeDisabled();
  });
});
