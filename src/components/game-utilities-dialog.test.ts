/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GameUtilitiesDialog } from "@/components/game-utilities-dialog";
import { Input } from "@/components/ui/input";
import { ClientRequestError, requestJson } from "@/lib/client-request";
import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";
import type { GameRecord } from "@/modules/game-hub/types";
import type { GameUtilityProps } from "@/modules/game-hub/utilities/types";

vi.mock("next/dynamic", () => ({
  default: () => function TestUtilityPanel({ draft, disabled, onChange }: GameUtilityProps) {
    return createElement(Input, { "aria-label": "패널 메모", value: draft.notes, disabled, onChange: (event) => onChange({ ...draft, notes: event.target.value }) });
  },
}));
vi.mock("@/lib/client-request", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/client-request")>(), requestJson: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const profile = getGameProfile("arknights")!;
const baseUrl = "/api/v1/game-workspaces/arknights/records";
const request = vi.mocked(requestJson);
const original: GameRecord = {
  ...createEmptyGameRecord(profile), title: "첫 공략", notes: "보존할 기존 메모", gameKey: "arknights",
  id: "a37156dd-04d3-4e99-83ba-d5096f122664", updatedAt: "2026-10-15T03:00:00.001Z",
};
const second: GameRecord = { ...original, title: "두 번째 공략", id: "c635d902-106f-4a86-97ca-5597d0a0f2df", notes: "두 번째 메모" };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

function mount() {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  return { ...render(createElement(GameUtilitiesDialog, { profile, initialRecordId: original.id, onSaved, onClose })), onSaved, onClose };
}

async function loaded() {
  await screen.findByRole("textbox", { name: "기록 이름" });
  await waitFor(() => expect(screen.getByRole("button", { name: "유틸 기록 새로고침" })).toBeEnabled());
}

const changeTitle = (title = "수정한 공략") => fireEvent.change(screen.getByRole("textbox", { name: "기록 이름" }), { target: { value: title } });
const confirmDiscard = () => fireEvent.click(screen.getByRole("button", { name: "변경 버리기" }));

beforeEach(() => { request.mockReset(); request.mockResolvedValueOnce({ records: [original, second] }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("GameUtilitiesDialog persistence and draft lifecycle", () => {
  it("only reads on opening and aborts the in-flight GET when unmounted", async () => {
    const pending = deferred<{ records: GameRecord[] }>();
    request.mockReset(); request.mockReturnValueOnce(pending.promise);
    const view = mount();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(baseUrl, expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }), expect.any(String));
    const options = request.mock.calls[0][1]!;
    expect(options.method).toBeUndefined();
    expect(options.body).toBeUndefined();
    expect(screen.getByRole("status")).toHaveTextContent("불러오고 있습니다");
    view.unmount();
    expect(options.signal?.aborted).toBe(true);
    await act(async () => pending.resolve({ records: [original] }));
    expect(view.onSaved).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("saves the complete edited draft with the selected record's CAS token", async () => {
    const saved = { ...original, title: "수정한 공략", notes: "계산 패널에서 수정", updatedAt: "2026-10-15T03:00:00.002Z" };
    request.mockResolvedValueOnce({ record: saved });
    const view = mount();
    await loaded();
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "유틸 저장" })).toBeDisabled();
    changeTitle();
    fireEvent.change(screen.getByRole("textbox", { name: "패널 메모" }), { target: { value: saved.notes } });
    fireEvent.click(screen.getByRole("button", { name: "유틸 저장" }));
    await waitFor(() => expect(view.onSaved).toHaveBeenCalledWith(saved));
    const [url, options] = request.mock.calls[1];
    expect(url).toBe(`${baseUrl}/${original.id}`);
    expect(options).toMatchObject({ method: "PATCH", headers: { "content-type": "application/json" } });
    expect(JSON.parse(options!.body as string)).toEqual({
      title: saved.title, status: original.status, notes: saved.notes, fields: original.fields, tables: original.tables, expectedUpdatedAt: original.updatedAt,
    });
    expect(screen.getByRole("button", { name: "유틸 저장" })).toBeDisabled();
    expect(view.onClose).not.toHaveBeenCalled();
    expect(original.title).toBe("첫 공략");
    expect(original.notes).toBe("보존할 기존 메모");
  });

  it("keeps a conflicting draft and can store it as a new record without a stale token", async () => {
    request.mockRejectedValueOnce(new ClientRequestError({ kind: "http", status: 409, message: "다른 곳에서 변경된 기록" }));
    const copy = { ...original, id: "e7abf4dc-d2e7-4f87-b5bc-3f178b60d246", title: "충돌한 초안 (복사)", notes: "보존해야 할 초안" };
    request.mockResolvedValueOnce({ record: copy });
    const view = mount();
    await loaded();
    changeTitle("충돌한 초안");
    fireEvent.change(screen.getByRole("textbox", { name: "패널 메모" }), { target: { value: copy.notes } });
    fireEvent.click(screen.getByRole("button", { name: "유틸 저장" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("textbox", { name: "기록 이름" })).toHaveValue("충돌한 초안");
    expect(screen.getByRole("textbox", { name: "패널 메모" })).toHaveValue(copy.notes);
    expect(screen.getByRole("button", { name: "유틸 저장" })).toBeDisabled();
    expect(view.onSaved).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "새 기록으로 보관" }));
    await waitFor(() => expect(view.onSaved).toHaveBeenCalledWith(copy));
    const [url, options] = request.mock.calls[2];
    expect(url).toBe(baseUrl);
    expect(options?.method).toBe("POST");
    expect(JSON.parse(options!.body as string)).toEqual({ title: copy.title, status: original.status, fields: original.fields, tables: original.tables, notes: copy.notes });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("protects dirty close and beforeunload while allowing an explicit discard", async () => {
    const view = mount();
    await loaded(); changeTitle();
    const beforeUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnload);
    expect(beforeUnload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.getByRole("alertdialog", { name: "변경 내용을 버릴까요?" })).toBeVisible();
    expect(view.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(screen.getByRole("textbox", { name: "기록 이름" })).toHaveValue("수정한 공략");
    expect(view.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    confirmDiscard();
    expect(view.onClose).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    view.unmount();
    const afterUnmount = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(afterUnmount);
    expect(afterUnmount.defaultPrevented).toBe(false);
  });

  it("confirms a dirty record switch and preserves the draft when cancelled", async () => {
    mount(); await loaded(); changeTitle();
    fireEvent.click(screen.getByRole("button", { name: "두 번째 공략 유틸 열기" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(screen.getByRole("textbox", { name: "기록 이름" })).toHaveValue("수정한 공략");
    fireEvent.click(screen.getByRole("button", { name: "두 번째 공략 유틸 열기" }));
    confirmDiscard();
    expect(screen.getByRole("textbox", { name: "기록 이름" })).toHaveValue(second.title);
    expect(screen.getByRole("textbox", { name: "패널 메모" })).toHaveValue(second.notes);
    expect(screen.getByRole("button", { name: "유틸 저장" })).toBeDisabled();
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation before replacing a dirty draft with a refreshed server record", async () => {
    const refreshed = { ...original, title: "서버의 최신 공략", updatedAt: "2026-10-15T03:00:00.009Z" };
    request.mockResolvedValueOnce({ records: [refreshed, second] });
    mount(); await loaded(); changeTitle();
    fireEvent.click(screen.getByRole("button", { name: "유틸 기록 새로고침" }));
    expect(request).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(screen.getByRole("textbox", { name: "기록 이름" })).toHaveValue("수정한 공략");
    fireEvent.click(screen.getByRole("button", { name: "유틸 기록 새로고침" }));
    confirmDiscard();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "기록 이름" })).toHaveValue(refreshed.title));
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1][0]).toBe(baseUrl);
    expect(request.mock.calls[1][1]?.method).toBeUndefined();
    expect(screen.getByRole("button", { name: "유틸 저장" })).toBeDisabled();
  });

  it("serializes mutations and disables edits, creation, close and reload while saving", async () => {
    const pending = deferred<{ record: GameRecord }>();
    request.mockReturnValueOnce(pending.promise);
    const view = mount(); await loaded();
    fireEvent.change(screen.getByRole("textbox", { name: "새 기록 이름" }), { target: { value: "중복 생성 금지" } });
    changeTitle();
    const save = screen.getByRole("button", { name: "유틸 저장" });
    fireEvent.click(save); fireEvent.click(save);
    expect(request).toHaveBeenCalledTimes(2);
    for (const name of ["저장 중", "만들기", "닫기", "유틸 기록 새로고침", "두 번째 공략 유틸 열기"]) expect(screen.getByRole("button", { name })).toBeDisabled();
    for (const name of ["기록 이름", "새 기록 이름", "패널 메모"]) expect(screen.getByRole("textbox", { name })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "만들기" }));
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    fireEvent.click(screen.getByRole("button", { name: "유틸 기록 새로고침" }));
    expect(view.onClose).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(2);
    const saved = { ...original, title: "수정한 공략", updatedAt: "2026-10-15T03:00:00.002Z" };
    await act(async () => pending.resolve({ record: saved }));
    expect(view.onSaved).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("textbox", { name: "기록 이름" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "닫기" })).toBeEnabled();
  });
});
