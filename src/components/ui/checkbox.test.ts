/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Checkbox } from "@/components/ui/checkbox";

afterEach(cleanup);

describe("Checkbox", () => {
  it("announces a partial selection as mixed, marks it with a dash and resolves it to checked", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(h(Checkbox, { checked: "indeterminate", onCheckedChange: changed, "aria-label": "카드 결제 전체 포함" }));

    const checkbox = screen.getByRole("checkbox", { name: "카드 결제 전체 포함" });
    expect(checkbox).toHaveAttribute("aria-checked", "mixed");
    // The indicator's own state is what swaps the check for the dash.
    const indicator = checkbox.querySelector("[data-slot=checkbox-indicator]");
    expect(indicator).toHaveAttribute("data-state", "indeterminate");
    expect(indicator?.querySelector(".lucide-minus")).toBeInTheDocument();
    await user.click(checkbox);
    expect(changed).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("marks a full selection as checked, not mixed", () => {
    render(h(Checkbox, { checked: true, "aria-label": "카드 결제 전체 포함" }));

    const checkbox = screen.getByRole("checkbox", { name: "카드 결제 전체 포함" });
    expect(checkbox).toHaveAttribute("aria-checked", "true");
    expect(checkbox.querySelector("[data-slot=checkbox-indicator]")).toHaveAttribute("data-state", "checked");
  });

  it("toggles with the keyboard and ignores input while disabled", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    const { rerender } = render(h(Checkbox, { checked: true, onCheckedChange: changed, "aria-label": "계산 포함" }));

    const checkbox = screen.getByRole("checkbox", { name: "계산 포함" });
    expect(checkbox).toBeChecked();
    await user.tab();
    expect(checkbox).toHaveFocus();
    await user.keyboard(" ");
    expect(changed).toHaveBeenLastCalledWith(false);

    rerender(h(Checkbox, { checked: false, disabled: true, onCheckedChange: changed, "aria-label": "계산 포함" }));
    expect(checkbox).not.toBeChecked();
    await user.click(checkbox);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
