/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { KnowledgeHubActions, KnowledgeHubToolbar } from "@/components/knowledge-hub-toolbar";

const { push, refresh, toastError } = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

vi.mock("sonner", () => ({ toast: { error: toastError } }));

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
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("KnowledgeHubActions creation", () => {
  it("offers the trash beside creation and returns from the trash without creating", () => {
    const { rerender } = render(createElement(KnowledgeHubActions, { trash: false }));
    expect(screen.getByRole("link", { name: "휴지통" })).toHaveAttribute("href", "/knowledge?trash=1");
    expect(screen.getByRole("button", { name: "새 페이지" })).toBeEnabled();

    rerender(createElement(KnowledgeHubActions, { trash: true }));
    expect(screen.getByRole("link", { name: "문서로 돌아가기" })).toHaveAttribute("href", "/knowledge");
    expect(screen.queryByRole("button", { name: "새 페이지" })).not.toBeInTheDocument();
  });

  it("refreshes after navigating to a successfully created document", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ document: { id: "new-page" } })));
    render(createElement(KnowledgeHubActions, { trash: false }));

    fireEvent.click(screen.getByRole("button", { name: "새 페이지" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(push).toHaveBeenCalledWith("/knowledge/pages/new-page");
    expect(push.mock.invocationCallOrder[0]).toBeLessThan(refresh.mock.invocationCallOrder[0]);
  });

  it("keeps the current page and cache when creation fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "FAILED" }, { status: 503 })));
    render(createElement(KnowledgeHubActions, { trash: false }));

    fireEvent.click(screen.getByRole("button", { name: "새 페이지" }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("페이지를 만들지 못했습니다."));
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "새 페이지" })).toBeEnabled();
  });
});
