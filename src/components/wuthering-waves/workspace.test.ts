/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WuwaCatalog } from "@/modules/wuthering-waves/catalog-types";
import { useWuwaRecords } from "./use-records";
import { WuwaWorkspace } from "./workspace";

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("next/image", () => ({ default: (props: Record<string, unknown>) => {
  const attrs = { ...props };
  delete attrs.fill;
  delete attrs.unoptimized;
  return h("img", attrs);
} }));
vi.mock("./use-records", () => ({ useWuwaRecords: vi.fn() }));

const catalog: WuwaCatalog = {
  schemaVersion: 1, version: "test", resourceVersion: "test", fetchedAt: "2026-10-28", sourceUpdatedAt: "2026-10-28",
  sources: [], limitations: [], images: { count: 0, manifest: [] }, characters: [], weapons: [], echoes: [], sonatas: [], items: [],
};

function setup(overrides: Partial<ReturnType<typeof useWuwaRecords>> = {}) {
  vi.mocked(useWuwaRecords).mockReturnValue({
    records: [], draft: null, editingId: null, dirty: false, saving: false, loading: false,
    error: "", notice: "", recovery: false, recoveryValid: false, createUncertain: false,
    startNew: vi.fn(), edit: vi.fn(), change: vi.fn(), save: vi.fn(), reload: vi.fn(),
    recover: vi.fn(), discardRecovery: vi.fn(), close: vi.fn(), ...overrides,
  });
  render(h(WuwaWorkspace, { userId: "owner", catalog, initialRecords: [] }));
}

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("명조 작업 공간 자유 페이지", () => {
  it("opens the Wuthering Waves notebook from the workspace header", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ notebook: { gameId: "wuwa", homeDocumentId: "home" } }));
    vi.stubGlobal("fetch", fetcher);
    setup();

    const button = screen.getByRole("button", { name: "자유 페이지" });
    expect(button).toBeVisible();
    expect(button).toBeEnabled();
    expect(button.closest("header")).not.toBeNull();
    fireEvent.click(button);

    await waitFor(() => expect(push).toHaveBeenCalledWith("/games/wuwa/pages/home"));
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/v1/game-workspaces/wuthering-waves/notebook", expect.objectContaining({ method: "POST" }));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each(["dirty", "saving", "loading", "recovery", "createUncertain"] as const)("prevents notebook navigation while %s", (state) => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    setup({ [state]: true });

    const button = screen.getByRole("button", { name: "자유 페이지", hidden: true });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(fetcher).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});
