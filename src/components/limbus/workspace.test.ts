/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement, type AnchorHTMLAttributes, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LimbusCatalog } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, type LimbusWorkspace as WorkspaceState, type LimbusWorkspaceSnapshot } from "@/modules/limbus/workspace";

const mocks = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), requestJson: vi.fn(), success: vi.fn(), editorChange: undefined as ((state: WorkspaceState) => void) | undefined, deckBusy: undefined as ((busy: boolean) => void) | undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => createElement("a", props, children) };
});
vi.mock("sonner", () => ({ toast: { success: mocks.success } }));
vi.mock("@/lib/client-request", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/client-request")>(), requestJson: mocks.requestJson }));
vi.mock("@/components/game-workspace-visuals", () => ({ GameLogo: () => null }));
vi.mock("@/components/limbus/catalog-image", () => ({ CatalogImage: () => null }));
vi.mock("@/components/limbus/collection", async () => {
  const { createElement } = await import("react");
  return { LimbusCollection: ({ state, onChange, disabled }: { state: WorkspaceState; onChange: (state: WorkspaceState) => void; disabled: boolean }) => { mocks.editorChange = onChange; return createElement("div", null,
    createElement("span", { "data-testid": "draft-level" }, state.ownedIdentities["10101"]?.level ?? "미보유"),
    createElement("button", { disabled, onClick: () => onChange({ ...state, ownedIdentities: { "10101": { level: 2, uptie: 1 } } }) }, "도감 수정"),
    createElement("button", { disabled, onClick: () => onChange({ ...state, ownedIdentities: { missing: { level: 1, uptie: 1 } } }) }, "잘못된 초안"),
  ); } };
});
vi.mock("@/components/limbus/decks", async () => {
  const { createElement } = await import("react");
  return { LimbusDecks: ({ state, onChange, onBusyChange }: { state: WorkspaceState; onChange: (state: WorkspaceState) => void; onBusyChange?: (busy: boolean) => void }) => {
    mocks.editorChange = onChange; mocks.deckBusy = onBusyChange;
    return createElement("span", { "data-testid": "deck-level" }, state.ownedIdentities["10101"]?.level ?? "미보유");
  } };
});
vi.mock("@/components/limbus/dungeon", () => ({ LimbusDungeon: () => null }));
vi.mock("@/components/limbus/growth", () => ({ LimbusGrowth: () => null }));

import { ClientRequestError } from "@/lib/client-request";
import { LimbusWorkspace } from "./workspace";

const catalog: LimbusCatalog = {
  metadata: { version: "test", updatedAt: "2026-10-23", importedAt: "2026-10-23", sources: [] },
  identities: [{ id: "10101", name: "LCB 수감자", nameEn: "LCB Sinner", image: "/identity.webp", localization: "ko", sinnerId: 1, rarity: 1, season: "0", keywords: [], skills: [], passive: "", supportPassive: "", maxUptie: 4 }],
  egos: [], gifts: [], themePacks: [], choiceEvents: [],
  growth: { levelCap: 65, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};
const updatedAt = "2026-10-23T00:00:00.001Z";
function mount(initial: LimbusWorkspaceSnapshot = { state: createEmptyLimbusWorkspace(), updatedAt: null }, options: { userId?: string; initialTab?: string } = {}) {
  return render(createElement(LimbusWorkspace, { catalog, initial, legacyRecords: [], initialTab: options.initialTab ?? "collection", currentWeek: "2026-10-22", userId: options.userId ?? "test-user" }));
}
function draftState(): WorkspaceState {
  return { ...createEmptyLimbusWorkspace(), ownedIdentities: { "10101": { level: 2, uptie: 1 } } };
}
function backupFile(state: WorkspaceState): File {
  const file = new File(["backup"], "limbus.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => JSON.stringify({ kind: "life-os-limbus", state }) });
  return file;
}
function upload(file: File) {
  fireEvent.change(screen.getByLabelText("백업 파일 가져오기"), { target: { files: [file] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requestJson.mockReset();
  mocks.editorChange = undefined; mocks.deckBusy = undefined;
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/games/workspaces/limbus-company?tab=collection");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Limbus workspace save and backup boundaries", () => {
  it("saves the edited draft with the optimistic version and marks it clean only after success", async () => {
    mocks.requestJson.mockResolvedValueOnce({ state: draftState(), updatedAt });
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    expect(screen.getByRole("status")).toHaveTextContent("저장되지 않은 변경");
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalled());
    const [url, init] = mocks.requestJson.mock.calls[0];
    expect(url).toBe("/api/v1/limbus/workspace");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ state: draftState(), expectedUpdatedAt: null });
    expect(screen.getByRole("status")).toHaveTextContent("모든 변경이 저장");
    expect(screen.getByRole("button", { name: "관리실 저장" })).toBeDisabled();
  });

  it("keeps the draft after a stale-write conflict and after canceling a reload", async () => {
    mocks.requestJson.mockRejectedValueOnce(new ClientRequestError({ kind: "http", status: 409, code: "LIMBUS_WORKSPACE_CONFLICT", message: "다른 화면에서 변경됨" }));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("다른 화면에서 변경됨");
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "관리실 저장" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "최신 기록 불러오기" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "취소" }));
    expect(mocks.requestJson).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    expect(screen.getByRole("status")).toHaveTextContent("저장되지 않은 변경");

    mocks.requestJson.mockResolvedValueOnce({ state: createEmptyLimbusWorkspace(), updatedAt });
    fireEvent.click(screen.getByRole("button", { name: "최신 기록 불러오기" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "최신 기록 불러오기" }));
    await waitFor(() => expect(screen.getByTestId("draft-level")).toHaveTextContent("미보유"));
    expect(mocks.requestJson).toHaveBeenLastCalledWith("/api/v1/limbus/workspace", { cache: "no-store" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("모든 변경이 저장");
  });

  it("rejects a catalog-invalid draft locally before a save request", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "잘못된 초안" }));
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("현재 도감에 없는 인격");
    expect(mocks.requestJson).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("저장되지 않은 변경");
  });

  it("shows semantic backup errors inside the open dialog without replacing the draft", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    const corrupt = createEmptyLimbusWorkspace();
    corrupt.ownedIdentities.missing = { level: 1, uptie: 1 };
    upload(backupFile(corrupt));
    const dialog = screen.getByRole("dialog", { name: "관리실 백업" });
    const alert = await within(dialog).findByRole("alert");
    expect(alert).toBeVisible();
    expect(alert).toHaveTextContent("현재 도감에 없는 인격");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("shows the 1MB file error in the backup dialog before reading it", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    const file = new File(["x".repeat(1_000_001)], "large.json", { type: "application/json" });
    const text = vi.fn();
    Object.defineProperty(file, "text", { value: text });
    upload(file);
    const alert = await within(screen.getByRole("dialog", { name: "관리실 백업" })).findByRole("alert");
    expect(alert).toBeVisible();
    expect(alert).toHaveTextContent("1MB 이하");
    expect(text).not.toHaveBeenCalled();
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("requires confirmation to restore a valid backup and keeps the server untouched", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    upload(backupFile(draftState()));
    const dialog = await screen.findByRole("alertdialog");
    expect(screen.getByTestId("draft-level")).toHaveTextContent("미보유");
    fireEvent.click(within(dialog).getByRole("button", { name: "백업 불러오기" }));
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    expect(screen.getByRole("status")).toHaveTextContent("저장되지 않은 변경");
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("protects dirty navigation, keeps editing on cancel and saves before routing", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    fireEvent.click(screen.getByRole("link", { name: "게임 허브" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("변경 내용을 저장하고 이동할까요?");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "계속 편집" }));
    expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.requestJson).not.toHaveBeenCalled();
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    mocks.requestJson.mockResolvedValueOnce({ state: draftState(), updatedAt });
    fireEvent.click(screen.getByRole("link", { name: "게임 허브" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "저장 후 이동" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/games"));
    expect(mocks.requestJson).toHaveBeenCalledTimes(1);
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
}
function delayedBackup(read: ReturnType<typeof deferred<string>>) {
  const file = new File(["backup"], "deferred.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: () => read.promise });
  return file;
}
function backupJson(level: number) {
  const state = draftState();
  state.ownedIdentities["10101"].level = level;
  return JSON.stringify({ kind: "life-os-limbus", state });
}
const draftKey = "life-os-limbus-draft:test-user";

describe("Limbus async editing and session drafts", () => {
  it("keeps the newest backup when an older file finishes later", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    const oldRead = deferred<string>(), newRead = deferred<string>();
    upload(delayedBackup(oldRead));
    expect(within(screen.getByRole("dialog")).getByRole("status")).toHaveTextContent("백업 파일을 읽는 중");
    expect(screen.getByText("관리실 저장").closest("button")).toBeDisabled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    upload(delayedBackup(newRead));
    await act(async () => newRead.resolve(backupJson(4)));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("백업으로 현재 초안을 교체");
    await act(async () => oldRead.resolve(backupJson(3)));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "백업 불러오기" }));
    expect(screen.getByTestId("draft-level")).toHaveTextContent("4");
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("invalidates a pending read on close and ignores it after reopening", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    const oldRead = deferred<string>();
    upload(delayedBackup(oldRead));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    await act(async () => oldRead.resolve(backupJson(3)));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).queryByRole("status")).not.toBeInTheDocument();
    upload(backupFile(draftState()));
    const confirmation = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirmation).getByRole("button", { name: "백업 불러오기" }));
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
  });

  it("ignores pending file errors after unmount", async () => {
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "백업" }));
    const read = deferred<string>();
    upload(delayedBackup(read));
    view.unmount();
    await act(async () => read.reject(new Error("late read error")));
    mount();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("blocks global actions and stale editor callbacks during deck code work", () => {
    mount(undefined, { initialTab: "decks" });
    act(() => mocks.editorChange!(draftState()));
    expect(screen.getByRole("button", { name: "관리실 저장" })).toBeEnabled();
    act(() => {
      mocks.deckBusy!(true);
      const stale = draftState(); stale.ownedIdentities["10101"].level = 55;
      mocks.editorChange!(stale);
    });
    expect(screen.getByTestId("deck-level")).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "관리실 저장" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "백업" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "자유 페이지" })).toBeDisabled();
    expect(screen.getByRole("tab", { name: "도감·보유" })).toBeDisabled();
    fireEvent.click(screen.getByRole("link", { name: "게임 허브" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(mocks.push).not.toHaveBeenCalled();
    act(() => {
      mocks.deckBusy!(false);
      const completed = draftState(); completed.ownedIdentities["10101"].level = 3;
      mocks.editorChange!(completed);
    });
    expect(screen.getByTestId("deck-level")).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: "관리실 저장" })).toBeEnabled();
  });

  it("keeps the outgoing draft immutable while a save is pending", async () => {
    const save = deferred<LimbusWorkspaceSnapshot>();
    mocks.requestJson.mockReturnValueOnce(save.promise);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    act(() => {
      const stale = draftState(); stale.ownedIdentities["10101"].level = 55;
      mocks.editorChange!(stale);
    });
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: "덱 편성" })).toBeDisabled();
    await act(async () => save.resolve({ state: draftState(), updatedAt }));
    expect(screen.getByRole("status")).toHaveTextContent("모든 변경이 저장");
  });

  it("persists a user-scoped draft and asks before restoring it after remount", () => {
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    const stored = window.sessionStorage.getItem(draftKey);
    expect(JSON.parse(stored!).state).toEqual(draftState());
    view.unmount();
    const other = mount(undefined, { userId: "another-user" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(window.sessionStorage.getItem(draftKey)).toBe(stored);
    other.unmount();
    mount();
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("저장하지 않은 임시 초안을 복구할까요?");
    expect(screen.getByTestId("draft-level")).toHaveTextContent("미보유");
    expect(window.sessionStorage.getItem(draftKey)).toBe(stored);
    fireEvent.click(within(dialog).getByRole("button", { name: "임시 초안 복구" }));
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("warns about newer server data and preserves the draft's optimistic base", async () => {
    const oldVersion = "2026-10-22T00:00:00.001Z";
    window.sessionStorage.setItem(draftKey, JSON.stringify({ version: 1, state: draftState(), baseUpdatedAt: oldVersion }));
    mocks.requestJson.mockRejectedValueOnce(new ClientRequestError({ kind: "http", status: 409, message: "다른 화면에서 변경됨" }));
    mount({ state: createEmptyLimbusWorkspace(), updatedAt });
    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("초안을 작성한 뒤 서버 기록이 변경");
    fireEvent.click(within(dialog).getByRole("button", { name: "임시 초안 복구" }));
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("다른 화면에서 변경됨");
    expect(JSON.parse(mocks.requestJson.mock.calls[0][1].body).expectedUpdatedAt).toBe(oldVersion);
    expect(screen.getByTestId("draft-level")).toHaveTextContent("2");
  });

  it("removes session drafts only after save success or an explicit discard", async () => {
    mocks.requestJson.mockResolvedValueOnce({ state: draftState(), updatedAt });
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    expect(window.sessionStorage.getItem(draftKey)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    await waitFor(() => expect(window.sessionStorage.getItem(draftKey)).toBeNull());
    view.unmount();
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    fireEvent.click(screen.getByRole("link", { name: "게임 허브" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "변경 버리고 이동" }));
    expect(window.sessionStorage.getItem(draftKey)).toBeNull();
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/games");
  });

  it("can discard a recovery candidate without changing server or current state", () => {
    window.sessionStorage.setItem(draftKey, JSON.stringify({ version: 1, state: draftState(), baseUpdatedAt: null }));
    mount();
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "초안 버리기" }));
    expect(window.sessionStorage.getItem(draftKey)).toBeNull();
    expect(screen.getByTestId("draft-level")).toHaveTextContent("미보유");
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("does not restore catalog-invalid stored drafts", () => {
    const invalid = createEmptyLimbusWorkspace(); invalid.ownedIdentities.missing = { level: 1, uptie: 1 };
    window.sessionStorage.setItem(draftKey, JSON.stringify({ version: 1, state: invalid, baseUpdatedAt: null }));
    mount();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("draft-level")).toHaveTextContent("미보유");
    expect(screen.getByText(/브라우저의 임시 초안을 읽지 못했습니다/)).toBeVisible();
  });

  it("keeps save usable when session storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("blocked"); });
    mocks.requestJson.mockResolvedValueOnce({ state: draftState(), updatedAt });
    mount();
    fireEvent.click(screen.getByRole("button", { name: "도감 수정" }));
    expect(screen.getByRole("button", { name: "관리실 저장" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "관리실 저장" }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalled());
    expect(screen.getByText(/이 브라우저에서는 임시 초안을 보관할 수 없습니다/)).toBeVisible();
  });
});
