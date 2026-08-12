/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { KnowledgeHubToolbar } from "@/components/knowledge-hub-toolbar";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("KnowledgeHubToolbar game filter", () => {
  it("searches games and applies the selected game to the URL", () => {
    render(createElement(KnowledgeHubToolbar, {
      games: [
        { id: "game-1", name: "림월드", icon: "🪐", iconAssetId: null },
        { id: "game-2", name: "발더스 게이트", icon: "🎲", iconAssetId: null },
      ],
      initialScope: "all",
      trash: false,
    }));

    fireEvent.click(screen.getByRole("combobox", { name: "게임 필터" }));
    fireEvent.change(screen.getByPlaceholderText("게임 검색"), {
      target: { value: "발더스" },
    });
    fireEvent.click(screen.getByRole("option", { name: /발더스 게이트/ }));
    fireEvent.click(screen.getByRole("button", { name: "검색" }));

    expect(push).toHaveBeenCalledWith("/knowledge?gameId=game-2");
  });
});
