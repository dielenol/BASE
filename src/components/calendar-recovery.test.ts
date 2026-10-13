/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/client-request", async () => ({ ...await vi.importActual("@/lib/client-request"), requestJson: vi.fn() }));
import { CalendarRecovery } from "@/components/calendar-recovery";
import { ClientRequestError, requestJson } from "@/lib/client-request";
const id = "11111111-1111-4111-8111-111111111111";
const initialRecovery = { intents: [{ id, title: "내 일정", operation: "update_event" as const, status: "conflict", payload: {}, updatedAt: "2026-10-13T00:00:00.000Z", lastError: null }], orphans: [] };
const inspection = { id, updatedAt: "2026-10-13T00:00:00.000Z", operation: "update_event", payload: { summary: "로컬 제목", startsAt: "2026-10-13T00:00:00Z", endsAt: "2026-10-13T01:00:00Z", timeZone: "Asia/Seoul" }, remote: { id: "google-event", summary: "원격 제목", start: { dateTime: "2026-10-13T02:00:00Z" }, end: { dateTime: "2026-10-13T03:00:00Z" } }, remoteEtag: "remote-v1" };
beforeEach(() => { vi.clearAllMocks(); vi.mocked(requestJson).mockResolvedValue(inspection); });
afterEach(cleanup);
async function openComparison() {
  render(h(CalendarRecovery, { initialRecovery, timeZone: "Asia/Seoul" }));
  fireEvent.click(screen.getByRole("button", { name: "내용 비교" }));
  await screen.findByText("원격 제목");
}
describe("calendar recovery decisions", () => {
  it("explains an uncertain legacy deletion and sends no delete before confirmation", async () => {
    vi.mocked(requestJson).mockResolvedValueOnce({ ...inspection, localDeleted: true });
    render(h(CalendarRecovery, { initialRecovery: { intents: [], orphans: [{ id, title: "삭제 상태 일정" }] }, timeZone: "Asia/Seoul" }));
    fireEvent.click(screen.getByRole("button", { name: "내용 비교" }));
    await screen.findByText(/당시 요청의 성공 여부를 알 수 없어/);
    expect(screen.queryByRole("button", { name: "로컬 내용으로 새 일정 생성" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "원격 일정 삭제" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    expect(requestJson).toHaveBeenCalledTimes(1);
    vi.mocked(requestJson).mockResolvedValueOnce({ resolved: true, queued: true });
    fireEvent.click(screen.getByRole("button", { name: "확인하고 적용" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(requestJson).toHaveBeenLastCalledWith(`/api/v1/calendar/recovery/${id}`, expect.objectContaining({ method: "POST", body: JSON.stringify({ action: "delete", expectedUpdatedAt: inspection.updatedAt, remoteEtag: "remote-v1" }) }));
  });
  it("keeps an empty recovery quiet", () => {
    render(h(CalendarRecovery, { initialRecovery: { intents: [], orphans: [] }, timeZone: "Asia/Seoul" }));
    expect(screen.getByText("복구가 필요한 일정 변경이 없습니다.")).toBeVisible();
    expect(requestJson).not.toHaveBeenCalled();
  });
  it("shows both versions, confirms a resolution and sends inspected revisions", async () => {
    await openComparison();
    expect(screen.getByText("로컬 제목")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "로컬 변경 다시 적용" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    expect(requestJson).toHaveBeenCalledTimes(1);
    vi.mocked(requestJson).mockResolvedValueOnce({ resolved: true, queued: true });
    fireEvent.click(screen.getByRole("button", { name: "확인하고 적용" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(requestJson).toHaveBeenLastCalledWith(`/api/v1/calendar/mutations/${id}`, expect.objectContaining({ method: "POST", body: JSON.stringify({ action: "reapply", expectedUpdatedAt: inspection.updatedAt, remoteEtag: "remote-v1" }) }));
  });
  it("requires reinspection after a 409 and hides the edit action for delete intents", async () => {
    vi.mocked(requestJson).mockResolvedValueOnce({ ...inspection, operation: "delete_event", payload: {} });
    await openComparison();
    expect(screen.queryByRole("button", { name: "내용 수정" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "로컬 변경 다시 적용" }));
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ kind: "http", status: 409, code: "REMOTE_CHANGED", message: "원격 변경" }));
    fireEvent.click(screen.getByRole("button", { name: "확인하고 적용" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: "로컬 변경 다시 적용" })).toBeDisabled();
    expect(refresh).not.toHaveBeenCalled();
    vi.mocked(requestJson).mockResolvedValueOnce({ ...inspection, remoteEtag: "remote-v2" });
    fireEvent.click(screen.getByRole("button", { name: "최신 원격 상태 다시 확인" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "로컬 변경 다시 적용" })).toBeEnabled());
  });
});
