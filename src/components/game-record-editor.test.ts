/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GameRecordEditor } from "@/components/game-record-editor";
import { ClientRequestError } from "@/lib/client-request";
import { createEmptyGameRecord, getGameProfile } from "@/modules/game-hub/catalog";

const profile = getGameProfile("fate-grand-order")!;
afterEach(cleanup);

describe("GameRecordEditor", () => {
  it("edits a RimWorld mod preset without exposing or clearing retired gameplay records", async () => {
    const rimworld = getGameProfile("rimworld")!;
    const input = {
      ...createEmptyGameRecord(rimworld), title: "기존 모드 구성", status: "archived" as const,
      fields: { version: "1.6", dlc: "Royalty", seed: "기존 시드", difficulty: "철인", storyteller: "Randy" },
      tables: { mods: [{ packageId: "ludeon.rimworld" }], journal: [{ event: "이전 사건" }], colonists: [{ name: "이전 정착민" }], goals: [{ target: "이전 목표", state: "완료" }] },
      notes: "이전 플레이 메모",
    };
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(createElement(GameRecordEditor, { profile: rimworld, initialValue: input, editing: true, onSave, onClose: vi.fn() }));
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["기본 정보", "모드 · 로드 순서"]);
    expect(screen.queryByLabelText("진행 상태")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("월드 시드 · 정착지")).not.toBeInTheDocument();
    expect(screen.queryByText("이전 플레이 메모")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("게임 버전"), { target: { value: "1.7" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith({ ...input, fields: { ...input.fields, version: "1.7" } }));
  });

  it("preserves a draft after a stale-save conflict and asks before discarding", async () => {
    const input = createEmptyGameRecord(profile);
    input.title = "원본 파티";
    const onClose = vi.fn();
    const onSave = vi.fn().mockRejectedValue(new ClientRequestError({ kind: "http", status: 409, message: "다른 화면에서 변경됨" }));
    render(createElement(GameRecordEditor, { profile, initialValue: input, editing: true, onSave, onClose }));
    fireEvent.change(screen.getByLabelText("파티 이름"), { target: { value: "수정한 파티" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("다른 화면에서 변경됨"));
    expect(screen.getByLabelText("파티 이름")).toHaveValue("수정한 파티");
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByRole("alertdialog")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "계속 작성" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("파티 이름")).toHaveValue("수정한 파티");
    expect(input.title).toBe("원본 파티");
  });
  it("serializes submission and prevents editing or cancellation until it settles", async () => {
    const input = createEmptyGameRecord(profile);
    input.title = "저장할 파티";
    let complete!: () => void;
    const onSave = vi.fn(() => new Promise<void>((resolve) => { complete = resolve; }));
    render(createElement(GameRecordEditor, { profile, initialValue: input, editing: false, onSave, onClose: vi.fn() }));
    const form = screen.getByLabelText("파티 이름").closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("파티 이름")).toBeDisabled();
    expect(screen.getByRole("button", { name: "취소" })).toBeDisabled();
    complete();
    await waitFor(() => expect(screen.getByRole("button", { name: "저장" })).toBeEnabled());
  });
});
