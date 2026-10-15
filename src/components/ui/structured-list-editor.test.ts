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

function PagedHarness({ count = 41, disabled = false }: { count?: number; disabled?: boolean }) {
  const [rows, setRows] = useState<Array<Record<string, string>>>(Array.from({ length: count }, (_, index) => ({ name: `항목 ${index + 1}`, action: `행동 ${index + 1}` })));
  return createElement(StructuredListEditor, { columns, rowLabel: "모드", value: rows, onChange: setRows, disabled, maxRows: 500 });
}
describe("StructuredListEditor pagination", () => {
  it("limits 500 rows to 20 mounted rows and labels page controls", () => {
    render(createElement(PagedHarness, { count: 500 }));
    expect(screen.getAllByRole("group")).toHaveLength(20);
    expect(screen.getByRole("navigation", { name: "모드 목록 페이지" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("1 / 25페이지 · 1–20 / 500개");
    expect(screen.getByRole("button", { name: "모드 이전 페이지" })).toBeDisabled();
    const next = screen.getByRole("button", { name: "모드 다음 페이지" });
    expect(next).toHaveAttribute("aria-controls");
    fireEvent.click(next);
    expect(screen.getByRole("status")).toHaveTextContent("2 / 25페이지 · 21–40 / 500개");
    expect(screen.queryByRole("group", { name: "모드 1" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "모드 21" })).getByLabelText("이름")).toHaveValue("항목 21");
    expect(within(screen.getByRole("group", { name: "모드 21" })).getByLabelText("이름")).toHaveFocus();
  });
  it("keeps up to 20 rows unpaginated and disables all controls while saving", () => {
    const { unmount } = render(createElement(PagedHarness, { count: 20 }));
    expect(screen.getAllByRole("group")).toHaveLength(20);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    unmount();
    render(createElement(PagedHarness, { count: 41, disabled: true }));
    expect(screen.getAllByRole("group")).toHaveLength(20);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
  });
  it("edits and moves full-array rows across page boundaries while preserving paired fields", () => {
    render(createElement(PagedHarness));
    fireEvent.change(within(screen.getByRole("group", { name: "모드 20" })).getByLabelText("행동"), { target: { value: "편집한 행동" } });
    fireEvent.click(screen.getByRole("button", { name: "모드 20 아래로" }));
    expect(screen.getByRole("status")).toHaveTextContent("2 / 3페이지");
    const moved = within(screen.getByRole("group", { name: "모드 21" }));
    expect(moved.getByLabelText("이름")).toHaveValue("항목 20");
    expect(moved.getByLabelText("행동")).toHaveValue("편집한 행동");
    expect(moved.getByLabelText("이름")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "모드 21 위로" }));
    expect(screen.getByRole("status")).toHaveTextContent("1 / 3페이지");
    expect(within(screen.getByRole("group", { name: "모드 20" })).getByLabelText("이름")).toHaveValue("항목 20");
    fireEvent.click(screen.getByRole("button", { name: "모드 다음 페이지" }));
    expect(within(screen.getByRole("group", { name: "모드 21" })).getByLabelText("이름")).toHaveValue("항목 21");
  });
  it("adds at the end and clamps to a valid page after the final row is deleted", () => {
    render(createElement(PagedHarness, { count: 40 }));
    fireEvent.click(screen.getByRole("button", { name: "모드 추가" }));
    expect(screen.getByRole("status")).toHaveTextContent("3 / 3페이지 · 41–41 / 41개");
    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(screen.getByLabelText("이름")).toHaveValue("");
    expect(screen.getByLabelText("이름")).toHaveFocus();
    expect(screen.getByRole("button", { name: "모드 41 아래로" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "모드 41 제거" }));
    expect(screen.getByRole("status")).toHaveTextContent("2 / 2페이지 · 21–40 / 40개");
    expect(screen.getAllByRole("group")).toHaveLength(20);
    expect(within(screen.getByRole("group", { name: "모드 40" })).getByLabelText("이름")).toHaveValue("항목 40");
    expect(within(screen.getByRole("group", { name: "모드 40" })).getByLabelText("이름")).toHaveFocus();
  });
  it("deletes by global index rather than the visible page index", () => {
    render(createElement(PagedHarness));
    fireEvent.click(screen.getByRole("button", { name: "모드 다음 페이지" }));
    fireEvent.click(screen.getByRole("button", { name: "모드 21 제거" }));
    expect(within(screen.getByRole("group", { name: "모드 21" })).getByLabelText("이름")).toHaveValue("항목 22");
    fireEvent.click(screen.getByRole("button", { name: "모드 이전 페이지" }));
    expect(within(screen.getByRole("group", { name: "모드 1" })).getByLabelText("이름")).toHaveValue("항목 1");
  });
  it("clamps rendering after an externally replaced array shrinks", () => {
    const props = { columns, rowLabel: "모드", value: Array.from({ length: 41 }, (_, index) => ({ name: String(index) })), onChange: () => undefined, maxRows: 500 };
    const { rerender } = render(createElement(StructuredListEditor, props));
    fireEvent.click(screen.getByRole("button", { name: "모드 다음 페이지" }));
    fireEvent.click(screen.getByRole("button", { name: "모드 다음 페이지" }));
    rerender(createElement(StructuredListEditor, { ...props, value: [{ name: "새 목록" }] }));
    expect(screen.getByRole("group", { name: "모드 1" })).toBeVisible();
    expect(screen.getByLabelText("이름")).toHaveValue("새 목록");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});

describe("StructuredListEditor numeric metadata", () => {
  it("preserves number constraints, explicit zero and defaults only new rows", () => {
    const numericColumns = [{ key: "amount", label: "수량", inputType: "number" as const, min: 0, max: 999, step: 1, initialValue: "10" }, { key: "ratio", label: "비율", inputType: "number" as const, min: 0, max: 999, step: "any" as const, initialValue: "0" }];
    function NumericHarness() {
      const [rows, setRows] = useState<Array<Record<string, string>>>([{ amount: "0", ratio: "0.25" }]);
      return createElement(StructuredListEditor, { columns: numericColumns, value: rows, rowLabel: "수치", onChange: setRows });
    }
    render(createElement(NumericHarness));
    const existing = screen.getByLabelText("수량");
    expect(existing).toHaveAttribute("type", "number");
    expect(existing).toHaveAttribute("min", "0");
    expect(existing).toHaveAttribute("max", "999");
    expect(existing).toHaveAttribute("step", "1");
    expect(existing).toHaveValue(0);
    expect(screen.getByLabelText("비율")).toHaveAttribute("step", "any");
    fireEvent.change(existing, { target: { value: "" } });
    expect(existing).toHaveValue(null);
    fireEvent.click(screen.getByRole("button", { name: "수치 추가" }));
    const added = within(screen.getByRole("group", { name: "수치 2" }));
    expect(added.getByLabelText("수량")).toHaveValue(10);
    expect(added.getByLabelText("비율")).toHaveValue(0);
    expect(within(screen.getByRole("group", { name: "수치 1" })).getByLabelText("수량")).toHaveValue(null);
  });
});
