/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { FilterActions, FilterField, FilterPanel } from "@/components/ui/filter-panel";

afterEach(cleanup);

describe("FilterPanel", () => {
  it("labels each control and keeps the form's own submission attributes", () => {
    const { container } = render(h(
      FilterPanel,
      { action: "/tasks", className: "mb-4" },
      h(FilterField, { label: "검색", htmlFor: "filter-query" }, h("input", { id: "filter-query", name: "q" })),
      h(FilterActions, null, h("button", { type: "submit" }, "적용")),
    ));

    const form = container.querySelector("form");
    expect(form).toHaveAttribute("action", "/tasks");
    expect(form).toHaveAttribute("data-slot", "filter-panel");
    expect(form).toHaveClass("mb-4", "flex-wrap");
    expect(screen.getByLabelText("검색")).toHaveAttribute("name", "q");
    expect(screen.getByRole("button", { name: "적용" }).closest("[data-slot=filter-actions]")).not.toBeNull();
  });

  it("lets a page hide the panel until a breakpoint without losing the flex layout", () => {
    const { container } = render(h(FilterPanel, { className: "hidden md:flex" }));
    const form = container.querySelector("form");
    expect(form).toHaveClass("hidden", "md:flex");
    expect(form).not.toHaveClass("flex");
  });
});
