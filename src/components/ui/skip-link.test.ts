/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { SkipLink } from "@/components/ui/skip-link";

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

function renderWithTarget(targetProps: Record<string, unknown> = {}) {
  render(h("div", null,
    h(SkipLink, { targetId: "content" }, "본문으로 건너뛰기"),
    h("main", { id: "content", ...targetProps }, h("button", null, "첫 작업")),
  ));
  return { link: screen.getByRole("link", { name: "본문으로 건너뛰기" }), target: screen.getByRole("main") };
}

describe("SkipLink", () => {
  it("moves focus to the target without adding a hash history entry", () => {
    const { link, target } = renderWithTarget();
    expect(link).toHaveAttribute("href", "#content");

    fireEvent.click(link);

    expect(target).toHaveFocus();
    expect(target).toHaveAttribute("tabindex", "-1");
    expect(window.location.hash).toBe("");
  });

  it("returns the landmark to its unfocusable state once focus moves on", () => {
    const { link, target } = renderWithTarget();
    fireEvent.click(link);

    screen.getByRole("button", { name: "첫 작업" }).focus();

    expect(target).not.toHaveAttribute("tabindex");
  });

  it("keeps a tabindex the target already owns", () => {
    const { link, target } = renderWithTarget({ tabIndex: 0 });
    fireEvent.click(link);

    screen.getByRole("button", { name: "첫 작업" }).focus();

    expect(target).toHaveAttribute("tabindex", "0");
  });
});
