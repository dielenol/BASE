/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeEditor } from "@/components/ui/code-editor";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function Harness({
  disabled = false,
  onRun = vi.fn(),
}: {
  disabled?: boolean;
  onRun?: () => void;
}) {
  const [value, setValue] = useState("return 12;");
  return createElement(CodeEditor, {
    "aria-label": "코드",
    value,
    onChange: setValue,
    onRun,
    disabled,
  });
}
describe("CodeEditor", () => {
  it("inserts indentation at selection and restores the editing caret", () => {
    let frame: FrameRequestCallback | undefined;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frame = callback;
      return 0;
    });
    render(createElement(Harness));
    const input = screen.getByRole("textbox") as HTMLTextAreaElement;
    input.setSelectionRange(7, 9);
    fireEvent.click(screen.getByRole("button", { name: "들여쓰기 삽입" }));
    expect(input).toHaveValue("return   ;");
    act(() => frame?.(0));
    expect(input.selectionStart).toBe(9);
    expect(input).toHaveFocus();
  });
  it("preserves native Tab navigation and runs with Ctrl/Command+Enter", async () => {
    const user = userEvent.setup();
    const run = vi.fn();
    render(createElement(Harness, { onRun: run }));
    const input = screen.getByRole("textbox");
    input.focus();
    const nativeTab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    fireEvent(input, nativeTab);
    expect(nativeTab.defaultPrevented).toBe(false);
    await user.tab();
    expect(input).not.toHaveFocus();
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(run).toHaveBeenCalledTimes(2);
    expect(input).toHaveAccessibleDescription(
      expect.stringContaining("Tab은 다음 컨트롤"),
    );
  });
  it("does not mutate or execute while disabled and bounds the source", () => {
    const run = vi.fn();
    const { rerender } = render(
      createElement(Harness, { disabled: true, onRun: run }),
    );
    expect(screen.getByRole("button")).toBeDisabled();
    expect(screen.getByRole("textbox")).toBeDisabled();
    fireEvent.keyDown(screen.getByRole("textbox"), {
      key: "Enter",
      ctrlKey: true,
    });
    expect(run).not.toHaveBeenCalled();
    rerender(createElement(Harness));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "x".repeat(30_001) },
    });
    expect(
      (screen.getByRole("textbox") as HTMLTextAreaElement).value,
    ).toHaveLength(30_000);
  });
});
