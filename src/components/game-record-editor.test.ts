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
