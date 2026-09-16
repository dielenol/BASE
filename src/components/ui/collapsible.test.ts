/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

afterEach(cleanup);

describe("Collapsible", () => {
  it("toggles with the keyboard, preserves focus and connects its trigger to the content", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(h(Collapsible, { defaultOpen: true, onOpenChange: changed },
      h(CollapsibleTrigger, { asChild: true }, h(Button, null, "분류")),
      h(CollapsibleContent, null, h("a", { href: "/tasks" }, "할 일")),
    ));

    const trigger = screen.getByRole("button", { name: "분류" });
    expect(document.getElementById(trigger.getAttribute("aria-controls")!)).toContainElement(screen.getByRole("link"));
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(changed).toHaveBeenLastCalledWith(false);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link")).toBeNull();
    expect(trigger).toHaveFocus();
    await user.keyboard(" ");
    expect(changed).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("link")).toBeVisible();
  });

  it("keeps a disabled trigger from changing the disclosure", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(h(Collapsible, { disabled: true, onOpenChange: changed },
      h(CollapsibleTrigger, { asChild: true }, h(Button, null, "분류")),
      h(CollapsibleContent, null, "내용"),
    ));
    const trigger = screen.getByRole("button", { name: "분류" });
    expect(trigger).toBeDisabled();
    await user.click(trigger);
    expect(changed).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});
