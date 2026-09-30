/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { GlobalSearch } from "@/components/global-search";

beforeEach(() => {
  // cmdk measures its list and scrolls the active item, which jsdom does not implement.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function closeSearch() {
  await screen.findByRole("dialog", { name: "전체 검색" });
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
}

describe("GlobalSearch focus return", () => {
  it("returns focus to the trigger that opened the dialog", async () => {
    render(h(GlobalSearch));
    const trigger = screen.getByRole("button", { name: "전체 검색" });

    fireEvent.click(trigger);
    await closeSearch();

    expect(trigger).toHaveFocus();
  });

  it("returns focus to where the shortcut was pressed", async () => {
    render(h("div", null, h("button", { type: "button" }, "작업 열기"), h(GlobalSearch)));
    const origin = screen.getByRole("button", { name: "작업 열기" });
    origin.focus();

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    await closeSearch();

    expect(origin).toHaveFocus();
  });
});
