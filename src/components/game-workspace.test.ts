/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRecordInput } from "@/modules/game-hub/types";
const { refreshRouter } = vi.hoisted(() => ({ refreshRouter: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshRouter }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/game-workspace-visuals", () => ({ GameLogo: () => null, gameAccents: { amber: { surface: "", border: "" } } }));
vi.mock("@/lib/client-request", async () => ({ ...await vi.importActual("@/lib/client-request"), requestJson: vi.fn() }));
vi.mock("next/dynamic", async () => {
  const { createElement } = await import("react");
  return { default: (loader: () => Promise<unknown>) => String(loader).includes("game-record-editor")
    ? function Editor({ initialValue, onSave }: { initialValue: GameRecordInput; onSave: (input: GameRecordInput) => Promise<void> }) {
      return createElement("button", { type: "button", onClick: () => void onSave({ ...initialValue, title: "새 기록" }) }, "편집 기록 저장");
    } : function Details() { return createElement("p", null, "기록 상세"); } };
});
import { GameWorkspace } from "@/components/game-workspace";
import { requestJson } from "@/lib/client-request";
import { GAME_PROFILES, createEmptyGameRecord } from "@/modules/game-hub/catalog";
import { summarizeGameRecord, type GameRecord } from "@/modules/game-hub/types";
const profile = GAME_PROFILES[0];
const record: GameRecord = { ...createEmptyGameRecord(profile), title: "내 기록", id: "11111111-1111-4111-8111-111111111111", gameKey: profile.key, updatedAt: "2026-10-13T00:00:00.000Z" };
const recordsUrl = `/api/v1/game-workspaces/${profile.key}/records`;
beforeEach(() => { vi.clearAllMocks(); window.history.replaceState(null, "", `/games/workspaces/${profile.key}`); });
afterEach(cleanup);
function renderWorkspace(initialRecord?: GameRecord) {
  return render(h(GameWorkspace, { profile, initialRecords: initialRecord ? [summarizeGameRecord(initialRecord)] : [], initialDetail: initialRecord, references: [], controls: [] }));
}
describe("game workspace cache refresh boundaries", () => {
  it("invalidates restored hub counts after creation while immediately showing the received record", async () => {
    const created = { ...record, title: "새 기록" };
    vi.mocked(requestJson).mockResolvedValueOnce({ record: created });
    renderWorkspace();
    fireEvent.click(screen.getByRole("button", { name: "새 세팅" }));
    fireEvent.click(screen.getByRole("button", { name: "편집 기록 저장" }));
    await waitFor(() => expect(refreshRouter).toHaveBeenCalledOnce());
    expect(screen.getByRole("heading", { name: "새 기록" })).toBeVisible();
    expect(window.location.search).toBe(`?recordId=${record.id}`);
    expect(requestJson).toHaveBeenCalledOnce();
    expect(requestJson).toHaveBeenCalledWith(recordsUrl, expect.objectContaining({ method: "POST" }), "기록을 저장하지 못했습니다.");
  });
  it("invalidates restored hub counts after deletion without requesting a second client list", async () => {
    vi.mocked(requestJson).mockResolvedValueOnce({ ok: true });
    renderWorkspace(record);
    fireEvent.click(screen.getByRole("button", { name: "기록 삭제" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(refreshRouter).toHaveBeenCalledOnce());
    expect(screen.queryByRole("heading", { name: record.title })).toBeNull();
    expect(requestJson).toHaveBeenCalledOnce();
    expect(requestJson).toHaveBeenCalledWith(`${recordsUrl}/${record.id}`, expect.objectContaining({ method: "DELETE" }), "기록을 삭제하지 못했습니다.");
  });
  it("keeps manual refresh to one summary request without refreshing the RSC route", async () => {
    vi.mocked(requestJson).mockResolvedValueOnce({ records: [summarizeGameRecord(record)] });
    renderWorkspace(record);
    fireEvent.click(screen.getByRole("button", { name: "기록 새로고침" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "기록 새로고침" })).toBeEnabled());
    expect(requestJson).toHaveBeenCalledExactlyOnceWith(`${recordsUrl}?view=summary`, { cache: "no-store" }, "기록을 불러오지 못했습니다.");
    expect(refreshRouter).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: record.title })).toBeVisible();
  });
});
