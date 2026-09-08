/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

beforeEach(() => vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("RadioGroup", () => {
  it("keeps the selected named value in form data and reports changes", () => {
    const changed = vi.fn();
    const { container } = render(h("form", {},
      h(RadioGroup, { name: "answer", defaultValue: "first", onValueChange: changed, "aria-label": "답변" },
        h(RadioGroupItem, { value: "first", "aria-label": "첫 번째" }),
        h(RadioGroupItem, { value: "second", "aria-label": "두 번째" }),
        h(RadioGroupItem, { value: "disabled", disabled: true, "aria-label": "사용 불가" }),
      ),
    ));
    const form = container.querySelector("form")!;
    expect(new FormData(form).get("answer")).toBe("first");
    fireEvent.click(screen.getByRole("radio", { name: "두 번째" }));
    expect(changed).toHaveBeenCalledWith("second");
    expect(new FormData(form).get("answer")).toBe("second");
    expect(screen.getByRole("radio", { name: "사용 불가" })).toBeDisabled();
    expect(screen.getByRole("radiogroup", { name: "답변" })).toBeVisible();
  });
});
