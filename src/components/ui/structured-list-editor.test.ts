/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { StructuredListEditor } from "@/components/ui/structured-list-editor";

afterEach(cleanup);
const columns = [{ key: "name", label: "이름" }, { key: "action", label: "행동", multiline: true }];
function Harness({ disabled = false }: { disabled?: boolean }) {
  const [rows, setRows] = useState<Array<Record<string, string>>>([{ name: "첫 번째", action: "스킬 사용" }, { name: "두 번째", action: "교대" }]);
  return createElement(StructuredListEditor, { columns, rowLabel: "단계", value: rows, onChange: setRows, disabled, maxRows: 3 });
}

describe("StructuredListEditor", () => {
  it("keeps row values together when moving, editing, and deleting ordered steps", () => {
    render(createElement(Harness));
    const first = within(screen.getByRole("group", { name: "단계 1" }));
    fireEvent.change(first.getByLabelText("행동"), { target: { value: "버프 후 스킬" } });
    fireEvent.click(screen.getByRole("button", { name: "단계 1 아래로" }));
    expect(within(screen.getByRole("group", { name: "단계 1" })).getByLabelText("이름")).toHaveValue("두 번째");
    const moved = within(screen.getByRole("group", { name: "단계 2" }));
    expect(moved.getByLabelText("이름")).toHaveValue("첫 번째");
    expect(moved.getByLabelText("행동")).toHaveValue("버프 후 스킬");
    fireEvent.click(screen.getByRole("button", { name: "단계 1 제거" }));
    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(screen.getByLabelText("이름")).toHaveValue("첫 번째");
    expect(screen.getByRole("button", { name: "단계 1 위로" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "단계 1 아래로" })).toBeDisabled();
  });
  it("adds editable rows up to the limit and allows another after removal", () => {
    render(createElement(Harness));
    fireEvent.click(screen.getByRole("button", { name: "단계 추가" }));
    expect(within(screen.getByRole("group", { name: "단계 3" })).getByLabelText("이름")).toHaveValue("");
    expect(screen.getByRole("button", { name: "단계 추가" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "단계 2 제거" }));
    expect(screen.getByRole("button", { name: "단계 추가" })).toBeEnabled();
  });
  it("disables both row fields and all mutation controls during a save", () => {
    render(createElement(Harness, { disabled: true }));
    for (const input of screen.getAllByRole("textbox")) expect(input).toBeDisabled();
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });
});
