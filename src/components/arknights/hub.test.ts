/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArknightsAccountState } from "@/modules/arknights/state";

vi.mock("@/lib/client-request", async () => ({ ...await vi.importActual("@/lib/client-request"), requestJson: vi.fn() }));
vi.mock("@/modules/arknights/planning", () => ({ calculateTrainingPlan: () => ({ goals: [], materials: [], experience: { required: 0, missing: 0, owned: 0 }, crafting: [], farmNeeds: [], warnings: [] }) }));
vi.mock("@/components/arknights/roster", () => ({ GoalDialog: () => null, RosterPanel: ({ state, onChange, disabled }: { state: ArknightsAccountState; onChange: (state: ArknightsAccountState) => void; disabled: boolean }) => h("div", null, h("p", null, `예산 ${state.budget.orundum}`), h("button", { disabled, onClick: () => onChange({ ...state, budget: { ...state.budget, orundum: state.budget.orundum + 600 } }) }, "계정 편집") ) }));
vi.mock("@/components/arknights/training", () => ({ TrainingPanel: () => null }));
vi.mock("@/components/arknights/future", () => ({ FuturePanel: () => null }));
vi.mock("@/components/arknights/notes", () => ({ NotesPanel: () => null }));
vi.mock("@/components/arknights/recruitment", () => ({ RecruitmentDialog: () => null }));

import { ArknightsHub } from "@/components/arknights-hub";
import { arknightsDraftKey } from "@/components/arknights/drafts";
import { ClientRequestError, requestJson } from "@/lib/client-request";
import type { ArknightsCatalog } from "@/modules/arknights/catalog-types";
import { createEmptyArknightsAccount } from "@/modules/arknights/state";

const catalog: ArknightsCatalog = { schemaVersion: 1, server: "KR", fetchedAt: "2026-10-23T00:00:00Z", sourceUpdatedAt: null, sources: [], operators: [], items: [], recruitmentTags: [], activities: [], limitations: [], level: { maxLevel: [], experience: [], lmd: [], promotionLmd: [] }, farming: { server: "KR", fetchedAt: "2026-10-23T00:00:00Z", source: "test", stages: [] } };
const updatedAt = "2026-10-22T00:00:00.000Z";
function setup(userId = "doctor-1", revision: string | null = updatedAt) { return render(h(ArknightsHub, { userId, initialAccount: { state: createEmptyArknightsAccount(), updatedAt: revision }, catalog, legacyRecords: [], notes: null })); }
async function edit() { await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" })); await userEvent.click(screen.getByRole("button", { name: "계정 편집" })); }
beforeEach(() => { vi.clearAllMocks(); window.sessionStorage.clear(); });
afterEach(cleanup);

describe("Arknights explicit account saving", () => {
  it("recovers account edits after leaving and remounting the workspace", async () => {
    const view = setup(); await edit(); view.unmount();
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "초안 복구" }));
    await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" }));
    expect(screen.getByText("예산 600")).toBeVisible();
    expect(screen.getByRole("button", { name: "변경사항 저장" })).toBeEnabled();
  });
  it("keeps drafts separate when the signed-in user changes without unmounting the hub", async () => {
    const view = setup(); await edit();
    const draft = window.sessionStorage.getItem(arknightsDraftKey("doctor-1"));
    view.rerender(h(ArknightsHub, { userId: "doctor-2", initialAccount: { state: createEmptyArknightsAccount(), updatedAt }, catalog, legacyRecords: [], notes: null }));
    await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" }));
    expect(screen.getByText("예산 0")).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "계정 편집" }));
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBe(draft);
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-2"))).not.toBeNull();
  });
  it("deliberately discards a recovered draft without writing the server", async () => {
    const view = setup(); await edit(); view.unmount();
    setup();
    await userEvent.click(await screen.findByRole("button", { name: "초안 버리기" }));
    await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" }));
    expect(screen.getByText("예산 0")).toBeVisible();
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBeNull();
    expect(requestJson).not.toHaveBeenCalled();
  });
  it("keeps a restored draft's original revision when the server changed while away", async () => {
    const view = setup(); await edit(); view.unmount();
    setup("doctor-1", "2026-10-23T00:00:00.000Z");
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("초안 작성 후 사이트에 저장한 내용이 바뀌었습니다");
    await userEvent.click(screen.getByRole("button", { name: "초안 복구" }));
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ message: "다른 화면에서 변경되었습니다.", kind: "http", status: 409 }));
    await userEvent.click(screen.getByRole("button", { name: "변경사항 저장" }));
    await screen.findByRole("alert");
    expect(JSON.parse(String(vi.mocked(requestJson).mock.calls[0][1]?.body)).expectedUpdatedAt).toBe(updatedAt);
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).not.toBeNull();
  });
  it("retains malformed storage until the user explicitly discards it", async () => {
    const raw = '{"version":99,"state":{}}';
    window.sessionStorage.setItem(arknightsDraftKey("doctor-1"), raw);
    setup();
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("임시 초안을 읽을 수 없습니다");
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBe(raw);
    expect(screen.queryByRole("button", { name: "초안 복구" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "초안 버리기" }));
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBeNull();
  });
  it("continues editing and warns if draft storage fails", async () => {
    const storage = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    try {
      setup(); await edit();
      expect(screen.getByText("예산 600")).toBeVisible();
      expect(screen.getByRole("status")).toHaveTextContent("이동하거나 새로고침하면");
      expect(screen.getByRole("status")).toHaveTextContent("입력을 잃을 수");
      expect(screen.getByRole("button", { name: "변경사항 저장" })).toBeEnabled();
    } finally { storage.mockRestore(); }
  });
  it("never lets a late save response remove edits made by a newer mount", async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(requestJson).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const view = setup(); await edit();
    await userEvent.click(screen.getByRole("button", { name: "변경사항 저장" }));
    view.unmount(); setup();
    await userEvent.click(await screen.findByRole("button", { name: "초안 복구" }));
    await edit();
    const newerDraft = window.sessionStorage.getItem(arknightsDraftKey("doctor-1"));
    const state = createEmptyArknightsAccount(); state.budget.orundum = 600;
    await act(async () => { finish({ account: { state, updatedAt: "2026-10-23T00:00:00.000Z" } }); });
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBe(newerDraft);
    expect(screen.getByText("예산 1200")).toBeVisible();
  });
  it("retains the draft after a failed save and retries using the original revision", async () => {
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ message: "네트워크 오류", kind: "network" }));
    setup(); await edit();
    await userEvent.click(screen.getByRole("button", { name: "변경사항 저장" }));
    await screen.findByRole("alert");
    expect(screen.getByText("예산 600")).toBeVisible();
    expect(screen.getByText("저장하지 않은 변경사항")).toBeVisible();
    expect(screen.getByRole("button", { name: "변경사항 저장" })).toBeEnabled();
    const init = vi.mocked(requestJson).mock.calls[0][1];
    expect(JSON.parse(String(init?.body))).toMatchObject({ expectedUpdatedAt: updatedAt, state: { budget: { orundum: 600 } } });
    cleanup(); setup();
    await userEvent.click(await screen.findByRole("button", { name: "초안 복구" }));
    await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" }));
    expect(screen.getByText("예산 600")).toBeVisible();
  });
  it("blocks a second write and account edits until the first request completes", async () => {
    let finish!: (value: unknown) => void;
    vi.mocked(requestJson).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    setup(); await edit();
    const save = screen.getByRole("button", { name: "변경사항 저장" });
    fireEvent.click(save); fireEvent.click(save);
    expect(requestJson).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "계정 편집" })).toBeDisabled();
    const state = createEmptyArknightsAccount(); state.budget.orundum = 600;
    finish({ account: { state, updatedAt: "2026-10-23T00:00:00.000Z" } });
    await waitFor(() => expect(save).toBeDisabled());
    expect(await screen.findByText("변경사항을 저장했습니다.")).toBeVisible();
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBeNull();
  });
  it("preserves conflicting input and reloads only after deliberate discard confirmation", async () => {
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ message: "다른 화면에서 변경되었습니다.", kind: "http", status: 409 }));
    setup(); await edit(); await userEvent.click(screen.getByRole("button", { name: "변경사항 저장" }));
    await screen.findByRole("alert");
    expect(screen.getByText("예산 600")).toBeVisible();
    await userEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "저장한 내용 불러오기" }));
    expect(requestJson).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByText("예산 600")).toBeVisible();
    vi.mocked(requestJson).mockResolvedValueOnce({ account: { state: createEmptyArknightsAccount(), updatedAt: "2026-10-23T00:00:00.000Z" } });
    await userEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "저장한 내용 불러오기" }));
    await userEvent.click(screen.getByRole("button", { name: "불러오기" }));
    expect(await screen.findByText("예산 0")).toBeVisible();
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBeNull();
    expect(requestJson).toHaveBeenLastCalledWith("/api/v1/arknights/account", { cache: "no-store" }, "저장한 내용을 불러오지 못했습니다.");
  });
  it("warns before unloading an unsaved account draft", async () => {
    setup(); await edit();
    await userEvent.click(screen.getByRole("tab", { name: "오늘" }));
    await userEvent.click(screen.getByRole("tab", { name: "오퍼레이터" }));
    expect(screen.getByText("예산 600")).toBeVisible();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
  it("keeps the browser draft if a confirmed latest-account read fails", async () => {
    setup(); await edit();
    const raw = window.sessionStorage.getItem(arknightsDraftKey("doctor-1"));
    await userEvent.click(screen.getByRole("button", { name: "저장한 내용 불러오기" }));
    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBe(raw);
    vi.mocked(requestJson).mockRejectedValueOnce(new ClientRequestError({ message: "연결 실패", kind: "network" }));
    await userEvent.click(screen.getByRole("button", { name: "저장한 내용 불러오기" }));
    await userEvent.click(screen.getByRole("button", { name: "불러오기" }));
    await screen.findByText("연결 실패");
    expect(window.sessionStorage.getItem(arknightsDraftKey("doctor-1"))).toBe(raw);
  });
});
