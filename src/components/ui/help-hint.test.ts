/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HelpHint } from "@/components/ui/help-hint";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const description = "쓴 날 가용현금이 줄고 결제일에 보유현금이 줄어듭니다.";
function renderHint() {
  render(h(TooltipProvider, null, h(HelpHint, { label: "카드 사용분", children: description })));
  return screen.getByRole("button", { name: "카드 사용분 도움말" });
}

describe("HelpHint", () => {
  it("explains the control on hover without requiring or pinning a mouse click", async () => {
    const user = userEvent.setup();
    const trigger = renderHint();

    fireEvent.pointerDown(trigger, { pointerType: "mouse" });
    fireEvent.pointerUp(trigger, { pointerType: "mouse" });
    fireEvent.click(trigger, { detail: 1 });
    expect(trigger).not.toHaveAccessibleDescription();
    await user.hover(trigger);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(description);
    expect(trigger).toHaveAccessibleDescription(description);
    expect(trigger).not.toHaveFocus();
  });

  it("opens on keyboard focus and dismisses with Escape without moving focus", async () => {
    const user = userEvent.setup();
    const trigger = renderHint();

    await user.tab();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleDescription(description);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveAccessibleDescription(description);
    await user.tab();
    expect(trigger).not.toHaveAccessibleDescription();
  });

  it("still describes keyboard focus after a touch gesture is cancelled", async () => {
    const user = userEvent.setup();
    const trigger = renderHint();
    fireEvent.pointerDown(trigger, { pointerType: "touch" });
    fireEvent.pointerCancel(trigger, { pointerType: "touch" });
    expect(trigger).not.toHaveAccessibleDescription();

    await user.tab();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAccessibleDescription(description);
  });
});
