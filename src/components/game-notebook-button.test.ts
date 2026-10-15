/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GameNotebookButton } from "@/components/game-notebook-button";

const { push, refresh, toastError } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), toastError: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("game freeform notebook entry", () => {
  it("opens the associated home after one request and refreshes the notebook navigation", async () => {
    let complete!: (response: Response) => void;
    const fetch = vi.fn(() => new Promise<Response>((resolve) => { complete = resolve; }));
    vi.stubGlobal("fetch", fetch);
    render(createElement(GameNotebookButton, { gameKey: "limbus-company" }));

    fireEvent.click(screen.getByRole("button", { name: "자유 페이지" }));
    const pending = screen.getByRole("button", { name: "페이지 여는 중" });
    expect(pending).toBeDisabled();
    fireEvent.click(pending);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/api/v1/game-workspaces/limbus-company/notebook", expect.objectContaining({ method: "POST" }));
    expect(push).not.toHaveBeenCalled();

    complete(Response.json({ notebook: { gameId: "game-id", homeDocumentId: "home-id" } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/games/game-id/pages/home-id"));
    expect(refresh).toHaveBeenCalledOnce();
    expect(push.mock.invocationCallOrder[0]).toBeLessThan(refresh.mock.invocationCallOrder[0]);
  });

  it("reports a failure without navigating and permits a retry", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "GAME_NOTEBOOK_ARCHIVED", message: "게임 노트북에서 복원해 주세요." }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ notebook: { gameId: "existing", homeDocumentId: "home" } }));
    vi.stubGlobal("fetch", fetch);
    render(createElement(GameNotebookButton, { gameKey: "rimworld" }));
    fireEvent.click(screen.getByRole("button", { name: "자유 페이지" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("게임 노트북에서 복원해 주세요."));
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "자유 페이지" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/games/existing/pages/home"));
  });

  it("keeps notebook entry disabled while another workspace write is pending", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(createElement(GameNotebookButton, { gameKey: "monster-hunter", disabled: true }));
    const button = screen.getByRole("button", { name: "자유 페이지" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(fetch).not.toHaveBeenCalled();
  });
});
