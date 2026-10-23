/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LimbusDecks } from "@/components/limbus/decks";
import { encodeTeamCode, parseTeamCode } from "@/modules/limbus/team-code";
import type { LimbusCatalog } from "@/modules/limbus/types";
import { createEmptyLimbusWorkspace, type LimbusDeck, type LimbusWorkspace } from "@/modules/limbus/workspace";

vi.mock("@/modules/limbus/team-code", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/limbus/team-code")>(),
  parseTeamCode: vi.fn(),
  encodeTeamCode: vi.fn(),
}));
const catalog: LimbusCatalog = {
  metadata: { version: "test", importedAt: "2026-10-23", updatedAt: "2026-10-23", sources: [] }, identities: [], egos: [], gifts: [], themePacks: [], choiceEvents: [],
  growth: { levelCap: 65, xp: [], uptie: {}, xpLux: [], threadLux: [], sourceNote: "" },
};
const members: LimbusDeck["members"] = Array.from({ length: 12 }, (_, index) => ({ sinnerId: index + 1, identityId: `1${String(index + 1).padStart(2, "0")}01`, egoIds: [], active: index < 6 }));
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function stateWithDeck(): LimbusWorkspace {
  return { ...createEmptyLimbusWorkspace(), decks: [{ id: "deck", name: "현재 덱", keyword: "", notes: "", members: [] }], selectedDeckId: "deck" };
}
function pasteAndImport(raw = " pasted game code ") {
  fireEvent.change(screen.getByLabelText("가져올 코드"), { target: { value: raw } });
  fireEvent.click(screen.getByRole("button", { name: "새 덱으로 가져오기" }));
}
beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
});
afterEach(cleanup);

describe("Limbus game-code operation lifecycle", () => {
  it("holds the parent busy guard until import can commit, then releases it before applying the result", async () => {
    const decoded = deferred<LimbusDeck["members"]>();
    vi.mocked(parseTeamCode).mockReturnValueOnce(decoded.promise);
    const events: string[] = [];
    const changed = vi.fn((next: LimbusWorkspace) => { events.push("change"); return next; });
    const busy = vi.fn((value: boolean) => { events.push(`busy:${value}`); });
    const state = createEmptyLimbusWorkspace();
    render(h(LimbusDecks, { catalog, state, disabled: false, onChange: changed, onBusyChange: busy }));
    pasteAndImport();
    expect(busy).toHaveBeenCalledExactlyOnceWith(true);
    expect(screen.getByLabelText("가져올 코드")).toBeDisabled();
    expect(screen.getByLabelText("가져올 코드")).toHaveValue(" pasted game code ");
    fireEvent.click(screen.getByRole("button", { name: "새 덱으로 가져오기" }));
    expect(parseTeamCode).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalled();
    await act(async () => { decoded.resolve(members); });
    expect(events).toEqual(["busy:true", "busy:false", "change"]);
    expect(changed.mock.lastCall?.[0].decks[0]).toMatchObject({ sourceCode: "pasted game code", members });
    expect(screen.getByLabelText("가져올 코드")).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent("가져왔습니다");
  });

  it("releases busy on unmount and ignores an import that resolves afterward", async () => {
    const decoded = deferred<LimbusDeck["members"]>();
    vi.mocked(parseTeamCode).mockReturnValueOnce(decoded.promise);
    const changed = vi.fn();
    const busy = vi.fn();
    const view = render(h(LimbusDecks, { catalog, state: createEmptyLimbusWorkspace(), disabled: false, onChange: changed, onBusyChange: busy }));
    pasteAndImport();
    view.unmount();
    expect(busy.mock.calls).toEqual([[true], [false]]);
    await act(async () => { decoded.resolve(members); });
    expect(changed).not.toHaveBeenCalled();
    expect(busy.mock.calls).toEqual([[true], [false]]);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("discards a pending import when the parent workspace has changed", async () => {
    const decoded = deferred<LimbusDeck["members"]>();
    vi.mocked(parseTeamCode).mockReturnValueOnce(decoded.promise);
    const changed = vi.fn();
    const busy = vi.fn();
    const state = createEmptyLimbusWorkspace();
    const view = render(h(LimbusDecks, { catalog, state, disabled: false, onChange: changed, onBusyChange: busy }));
    pasteAndImport();
    const replaced = { ...state, resources: { ...state.resources, thread: 500 } };
    view.rerender(h(LimbusDecks, { catalog, state: replaced, disabled: false, onChange: changed, onBusyChange: busy }));
    await act(async () => { decoded.resolve(members); });
    expect(changed).not.toHaveBeenCalled();
    expect(busy.mock.calls).toEqual([[true], [false]]);
    expect(screen.getByLabelText("가져올 코드")).toHaveValue(" pasted game code ");
    expect(screen.getByRole("button", { name: "새 덱으로 가져오기" })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("releases busy on decode failure while preserving raw input and the existing workspace", async () => {
    const decoded = deferred<LimbusDeck["members"]>();
    vi.mocked(parseTeamCode).mockReturnValueOnce(decoded.promise);
    const changed = vi.fn();
    const busy = vi.fn();
    render(h(LimbusDecks, { catalog, state: stateWithDeck(), disabled: false, onChange: changed, onBusyChange: busy }));
    pasteAndImport(" unchanged raw code ");
    await act(async () => { decoded.reject(new Error("잘못된 코드")); });
    expect(screen.getByRole("alert")).toHaveTextContent("잘못된 코드");
    expect(screen.getByLabelText("가져올 코드")).toHaveValue(" unchanged raw code ");
    expect(changed).not.toHaveBeenCalled();
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it("does not write to the clipboard if encoding resolves after unmount", async () => {
    const encoded = deferred<string>();
    vi.mocked(encodeTeamCode).mockReturnValueOnce(encoded.promise);
    const busy = vi.fn();
    const changed = vi.fn();
    const view = render(h(LimbusDecks, { catalog, state: stateWithDeck(), disabled: false, onChange: changed, onBusyChange: busy }));
    fireEvent.click(screen.getByRole("button", { name: "현재 덱 게임 코드 복사" }));
    expect(busy).toHaveBeenCalledExactlyOnceWith(true);
    view.unmount();
    await act(async () => { encoded.resolve("encoded game code"); });
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it("keeps the parent locked while clipboard permission is pending and cancels completion on unmount", async () => {
    const encoded = deferred<string>();
    const copied = deferred<void>();
    vi.mocked(encodeTeamCode).mockReturnValueOnce(encoded.promise);
    vi.mocked(navigator.clipboard.writeText).mockReturnValueOnce(copied.promise);
    const busy = vi.fn();
    const view = render(h(LimbusDecks, { catalog, state: stateWithDeck(), disabled: false, onChange: vi.fn(), onBusyChange: busy }));
    fireEvent.click(screen.getByRole("button", { name: "현재 덱 게임 코드 복사" }));
    await act(async () => { encoded.resolve("encoded game code"); });
    expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith("encoded game code");
    expect(busy.mock.calls).toEqual([[true]]);
    expect(screen.getByRole("button", { name: "현재 덱 게임 코드 복사" })).toBeDisabled();
    expect(screen.getByLabelText("생성된 코드")).toHaveValue("encoded game code");
    view.unmount();
    await act(async () => { copied.resolve(); });
    expect(busy.mock.calls).toEqual([[true], [false]]);
  });

  it("releases busy after encoding errors and clipboard failures", async () => {
    const busy = vi.fn();
    vi.mocked(encodeTeamCode).mockRejectedValueOnce(new Error("인격 확인 필요"));
    render(h(LimbusDecks, { catalog, state: stateWithDeck(), disabled: false, onChange: vi.fn(), onBusyChange: busy }));
    fireEvent.click(screen.getByRole("button", { name: "현재 덱 게임 코드 복사" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("인격 확인 필요");
    expect(busy.mock.calls).toEqual([[true], [false]]);
    vi.mocked(encodeTeamCode).mockResolvedValueOnce("encoded game code");
    vi.mocked(navigator.clipboard.writeText).mockRejectedValueOnce(new Error("permission denied"));
    fireEvent.click(screen.getByRole("button", { name: "현재 덱 게임 코드 복사" }));
    expect(await screen.findByRole("status")).toHaveTextContent("선택해 복사");
    expect(screen.getByLabelText("생성된 코드")).toHaveValue("encoded game code");
    expect(busy.mock.calls).toEqual([[true], [false], [true], [false]]);
  });
});
