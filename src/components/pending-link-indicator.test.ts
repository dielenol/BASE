/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { PendingLinkIndicator } from "@/components/pending-link-indicator";

const navigation = vi.hoisted(() => ({ pending: false }));
vi.mock("next/link", () => ({ useLinkStatus: () => navigation }));
afterEach(() => { cleanup(); navigation.pending = false; });

test("shows accessible link feedback and its overlay only while navigation is pending", () => {
  const shell = document.createElement("main");
  shell.id = "app-shell-content";
  document.body.append(shell);
  const indicator = h(PendingLinkIndicator, { fallback: h("span", null, "이동"), label: "메뉴 이동 중" });
  try {
    const { container, rerender } = render(indicator);
    expect(screen.getByText("이동")).toBeVisible();
    expect(container.querySelector("[data-link-pending]")).toBeNull();
    expect(shell.querySelector("[data-route-loading]")).toBeNull();

    navigation.pending = true;
    rerender(h(PendingLinkIndicator, { fallback: h("span", null, "이동"), label: "메뉴 이동 중" }));
    expect(within(container).getByRole("status")).toHaveTextContent("메뉴 이동 중");
    expect(container.querySelector('[data-link-pending="true"]')).toHaveAttribute("aria-hidden", "true");
    expect(shell.querySelector('[data-route-loading="true"]')).toHaveAttribute("aria-busy", "true");

    navigation.pending = false;
    rerender(indicator);
    expect(screen.queryByRole("status")).toBeNull();
    expect(container.querySelector("[data-link-pending]")).toBeNull();
    expect(shell.querySelector("[data-route-loading]")).toBeNull();
    expect(screen.getByText("이동")).toBeVisible();
  } finally {
    shell.remove();
  }
});
