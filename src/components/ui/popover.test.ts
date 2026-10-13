/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement, createRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
});

function DateTimeHandoff() {
  const [dateOpen, setDateOpen] = useState(true);
  return createElement("div", null,
    createElement(Popover, { open: dateOpen, onOpenChange: setDateOpen },
      createElement(PopoverTrigger, { asChild: true }, createElement("button", null, "날짜")),
      createElement(PopoverContent, { "aria-label": "날짜 선택" },
        createElement("button", { onClick: () => setDateOpen(false) }, "날짜 확정"))),
    createElement(Popover, null,
      createElement(PopoverTrigger, { asChild: true }, createElement("button", null, "시간")),
      createElement(PopoverContent, { "aria-label": "시간 선택" },
        createElement("input", { "aria-label": "시간 입력" }))));
}

function advanceCloseAutofocus() {
  act(() => vi.runOnlyPendingTimers());
}

describe("Popover close autofocus", () => {
  it("returns focus to the date trigger after an ordinary selection closes its popover", () => {
    render(createElement(DateTimeHandoff));
    fireEvent.click(screen.getByRole("button", { name: "날짜 확정" }));
    advanceCloseAutofocus();
    expect(screen.queryByRole("dialog", { name: "날짜 선택" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "날짜" })).toHaveFocus();
  });

  it("keeps a newly opened time popover focused when the previous date popover closes late", () => {
    render(createElement(DateTimeHandoff));
    fireEvent.click(screen.getByRole("button", { name: "날짜 확정" }));
    fireEvent.click(screen.getByRole("button", { name: "시간" }));
    expect(screen.getByRole("textbox", { name: "시간 입력" })).toHaveFocus();

    advanceCloseAutofocus();

    expect(screen.getByRole("dialog", { name: "시간 선택" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "시간 입력" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "날짜" })).not.toHaveFocus();
  });

  it.each([false, true])("returns focus to the trigger after Escape with modal=%s", (modal) => {
    render(createElement(Popover, { defaultOpen: true, modal },
      createElement(PopoverTrigger, { asChild: true }, createElement("button", null, "열기")),
      createElement(PopoverContent, { "aria-label": "선택" }, createElement("input", { "aria-label": "값" }))));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "값" }), { key: "Escape" });
    advanceCloseAutofocus();
    expect(screen.queryByRole("dialog", { name: "선택" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "열기" })).toHaveFocus();
  });

  it("keeps a parent modal dialog's focus trap and returns focus to its popover trigger", () => {
    render(createElement(Dialog, { defaultOpen: true },
      createElement(DialogContent, { "aria-describedby": undefined },
        createElement(DialogTitle, null, "일정"),
        createElement(Popover, null,
          createElement(PopoverTrigger, { asChild: true }, createElement("button", null, "시각")),
          createElement(PopoverContent, { "aria-label": "시각 선택" }, createElement("input", { "aria-label": "시각 입력" }))))));
    advanceCloseAutofocus();
    fireEvent.click(screen.getByRole("button", { name: "시각" }));
    expect(screen.getByRole("textbox", { name: "시각 입력" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "시각 입력" }), { key: "Escape" });
    advanceCloseAutofocus();
    expect(screen.getByRole("dialog", { name: "일정" })).toBeVisible();
    expect(screen.getByRole("button", { name: "시각" })).toHaveFocus();
  });

  it("preserves the caller's close callback, preventDefault, and content ref", () => {
    const ref = createRef<HTMLDivElement>();
    const onCloseAutoFocus = vi.fn((event: Event) => {
      event.preventDefault();
      screen.getByRole("button", { name: "다음 입력" }).focus();
    });
    render(createElement("div", null,
      createElement("button", null, "다음 입력"),
      createElement(Popover, { defaultOpen: true },
        createElement(PopoverTrigger, { asChild: true }, createElement("button", null, "열기")),
        createElement(PopoverContent, { ref, onCloseAutoFocus, "aria-label": "선택" },
          createElement("input", { "aria-label": "값" })))));
    expect(ref.current).toBe(screen.getByRole("dialog", { name: "선택" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "값" }), { key: "Escape" });
    advanceCloseAutofocus();
    expect(onCloseAutoFocus).toHaveBeenCalledOnce();
    expect(onCloseAutoFocus.mock.calls[0][0].defaultPrevented).toBe(true);
    expect(screen.getByRole("button", { name: "다음 입력" })).toHaveFocus();
    expect(ref.current).toBeNull();
  });
});
