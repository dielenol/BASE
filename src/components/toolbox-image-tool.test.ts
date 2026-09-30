/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToolboxImageTool } from "@/components/toolbox-image-tool";
import type { CutoutManifest } from "@/lib/toolbox-client";

const { toast } = vi.hoisted(() => ({
  toast: { success: vi.fn() },
}));

vi.mock("sonner", () => ({ toast }));

const originalPermissions = Object.getOwnPropertyDescriptor(navigator, "permissions");

beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:test-${Math.random()}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  // The task picker is a Radix Select, which measures and scrolls its list.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  toast.success.mockReset();
  if (originalPermissions) Object.defineProperty(navigator, "permissions", originalPermissions);
  else Reflect.deleteProperty(navigator, "permissions");
});

describe("ToolboxImageTool", () => {
  it("processes a file locally, exposes QA, and offers only one fallback", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ status: "ok" }))
      .mockResolvedValueOnce(pngResponse(primaryManifest))
      .mockResolvedValueOnce(pngResponse(fallbackManifest));
    vi.stubGlobal("fetch", fetchMock);
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(createElement(ToolboxImageTool, { toolboxUrl: "http://127.0.0.1:8000" }));

    expect(await screen.findByText("로컬 연결됨")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("원본 이미지"), {
      target: { files: [new File(["source"], "portrait.jpg", { type: "image/jpeg" })] },
    });
    fireEvent.keyDown(screen.getByRole("combobox", { name: "이미지 유형" }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "인물" }));
    fireEvent.click(screen.getByRole("button", { name: "누끼 만들기" }));

    expect(await screen.findByText("구조 검사 통과")).toBeInTheDocument();
    expect(screen.getByText(/BiRefNet HR Matting ·/)).toBeInTheDocument();
    const primaryRequest = fetchMock.mock.calls[1]?.[1] as RequestInit;
    expect((primaryRequest.body as FormData).get("task")).toBe("portrait");

    fireEvent.click(screen.getByRole("button", { name: /대체 모델 1회 실행/ }));
    expect(await screen.findByRole("button", { name: "대체 결과" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /대체 모델 1회 실행/ })).not.toBeInTheDocument();
    const fallbackRequest = fetchMock.mock.calls[2]?.[1] as RequestInit;
    expect((fallbackRequest.body as FormData).get("model_name")).toBe("lucida");

    fireEvent.click(screen.getByRole("button", { name: "선택 결과 PNG 저장" }));
    expect(anchorClick).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalledWith("검수한 투명 PNG 다운로드를 시작했습니다.");
  });

  it("shows the Chrome recovery path when local-network permission is denied", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: { query: vi.fn(async () => ({ state: "denied" })) },
    });

    render(createElement(ToolboxImageTool, { toolboxUrl: "http://127.0.0.1:8000" }));

    expect(await screen.findByText("Chrome 로컬 네트워크 권한이 필요합니다")).toBeInTheDocument();
    expect(screen.getByText(/로컬 네트워크 액세스/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 연결" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Toolbox 열기/ })).toHaveAttribute("href", "http://127.0.0.1:8000");
  });
});

const primaryManifest: CutoutManifest = {
  version: 1,
  selection_mode: "task",
  requested_task: "portrait",
  requested_model: null,
  model_name: "birefnet-hr-matting",
  model_label: "BiRefNet HR Matting",
  fallback_model: "lucida",
  fallback_model_label: "Lucida",
  quality_policy: "maximum",
  process_time_ms: 1000,
  quality: {
    width: 100,
    height: 100,
    alpha_min: 0,
    alpha_max: 255,
    transparent_ratio: 0.4,
    opaque_ratio: 0.5,
    soft_edge_ratio: 0.1,
    structurally_valid: true,
    warnings: [],
  },
};

const fallbackManifest: CutoutManifest = {
  ...primaryManifest,
  selection_mode: "model",
  requested_task: null,
  requested_model: "lucida",
  model_name: "lucida",
  model_label: "Lucida",
  fallback_model: "birefnet-hr-matting",
  fallback_model_label: "BiRefNet HR Matting",
  process_time_ms: 800,
};

function pngResponse(payload: CutoutManifest) {
  return new Response(new Uint8Array([137, 80, 78, 71]), {
    status: 200,
    headers: {
      "content-type": "image/png",
      "X-Cutout-Manifest": encodeManifest(payload),
    },
  });
}

function encodeManifest(payload: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
