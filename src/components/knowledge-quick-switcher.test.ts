/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KnowledgeQuickSwitcher } from "@/components/knowledge-quick-switcher";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/client-request", () => ({ requestJson: request }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const firstId = "00000000-0000-4000-8000-000000000001";
const secondId = "00000000-0000-4000-8000-000000000002";
const page = (id: string) => ({ id, title: id, parentId: null, gameId: null, icon: null, iconAssetId: null, isHome: false, position: 0, updatedAt: new Date().toISOString() });
beforeEach(() => { localStorage.clear(); request.mockReset(); localStorage.setItem("life-os:knowledge-favorites:migrated:owner", "1"); });
afterEach(cleanup);

describe("cross-notebook favorites", () => {
  it("updates one favorite without replacing favorites outside the current notebook", async () => {
    request.mockImplementation(async (_url: string, init?: RequestInit) => init?.method === "PUT" ? { documentIds: [secondId] } : { userId: "owner", documentIds: [firstId, secondId] });
    const { rerender } = render(createElement(KnowledgeQuickSwitcher, { documents: [page(firstId)], activeDocumentId: firstId }));
    await waitFor(() => expect(screen.getByRole("button", { name: "즐겨찾기 해제" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "즐겨찾기 해제" }));
    await waitFor(() => expect(request).toHaveBeenCalledWith("/api/v1/knowledge/favorites", expect.objectContaining({ method: "PUT", body: JSON.stringify({ documentId: firstId, favorite: false }) }), expect.any(String)));
    rerender(createElement(KnowledgeQuickSwitcher, { documents: [page(secondId)], activeDocumentId: secondId }));
    await waitFor(() => expect(screen.getByRole("button", { name: "즐겨찾기 해제" })).toBeEnabled());
    expect(localStorage.getItem("life-os:knowledge-favorites")).toBeNull();
  });
  it("makes an initial connection error recoverable", async () => {
    request.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ userId: "owner", documentIds: [firstId] });
    render(createElement(KnowledgeQuickSwitcher, { documents: [page(firstId)], activeDocumentId: firstId }));
    fireEvent.click(await screen.findByRole("button", { name: "즐겨찾기 다시 연결" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "즐겨찾기 해제" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: "즐겨찾기 다시 연결" })).not.toBeInTheDocument();
  });
});
