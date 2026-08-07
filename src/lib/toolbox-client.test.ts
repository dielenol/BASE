/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildCutoutFilename,
  decodeCutoutManifest,
  probeToolbox,
  requestCutout,
  resolveLoopbackToolboxOrigin,
  ToolboxClientError,
  validateCutoutFile,
  type CutoutManifest,
} from "@/lib/toolbox-client";

const manifest: CutoutManifest = {
  version: 1,
  selection_mode: "task",
  requested_task: "portrait",
  requested_model: null,
  model_name: "birefnet-hr-matting",
  model_label: "BiRefNet HR Matting",
  fallback_model: "lucida",
  fallback_model_label: "Lucida",
  quality_policy: "maximum",
  process_time_ms: 4321,
  quality: {
    width: 1200,
    height: 800,
    alpha_min: 0,
    alpha_max: 255,
    transparent_ratio: 0.4,
    opaque_ratio: 0.5,
    soft_edge_ratio: 0.1,
    structurally_valid: true,
    warnings: [],
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Toolbox loopback client", () => {
  it("accepts only an HTTP loopback origin", () => {
    expect(resolveLoopbackToolboxOrigin("http://127.0.0.1:8000/path")).toBe("http://127.0.0.1:8000");
    expect(resolveLoopbackToolboxOrigin("http://localhost:8010")).toBe("http://localhost:8010");
    expect(resolveLoopbackToolboxOrigin("http://[::1]:8000")).toBe("http://[::1]:8000");
    expect(resolveLoopbackToolboxOrigin("https://lenol.me")).toBeNull();
    expect(resolveLoopbackToolboxOrigin("http://127.0.0.1.evil.example")).toBeNull();
    expect(resolveLoopbackToolboxOrigin("http://user@127.0.0.1:8000")).toBeNull();
  });

  it("sends the source only to loopback with redirect protection", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const form = init?.body as FormData;
      expect(form.get("task")).toBe("portrait");
      expect(form.get("model_name")).toBeNull();
      return pngResponse(manifest);
    });
    vi.stubGlobal("fetch", fetchMock);
    const file = new File(["source"], "portrait.jpg", { type: "image/jpeg" });

    const result = await requestCutout({
      baseUrl: "http://127.0.0.1:8000",
      file,
      task: "portrait",
    });

    expect(result.manifest.model_name).toBe("birefnet-hr-matting");
    expect(result.blob.type).toBe("image/png");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:8000/api/remove",
      expect.objectContaining({
        credentials: "omit",
        mode: "cors",
        redirect: "error",
        referrerPolicy: "no-referrer",
      }),
    );
  });

  it("refuses a remote endpoint before fetch can receive the file", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const file = new File(["source"], "portrait.jpg", { type: "image/jpeg" });

    await expect(requestCutout({ baseUrl: "https://upload.example", file, task: "portrait" }))
      .rejects.toMatchObject({ kind: "invalid-url" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("validates the health contract and normalizes network failures", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ status: "ok" })));
    await expect(probeToolbox("http://localhost:8000")).resolves.toBeUndefined();

    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("blocked private host"); }));
    await expect(probeToolbox("http://localhost:8000"))
      .rejects.toMatchObject({ kind: "network", message: "이 Mac의 Toolbox에 연결하지 못했습니다." });
  });

  it("decodes QA metadata and rejects an incompatible manifest", () => {
    expect(decodeCutoutManifest(encodeManifest(manifest))).toEqual(manifest);
    expect(() => decodeCutoutManifest(encodeManifest({ version: 2 })))
      .toThrow(ToolboxClientError);
  });

  it("validates upload limits and produces a distinct PNG filename", () => {
    expect(validateCutoutFile(new File(["x"], "item.svg", { type: "image/svg+xml" })))
      .toContain("PNG, JPG");
    expect(validateCutoutFile(new File([], "item.png", { type: "image/png" })))
      .toContain("비어 있는");
    expect(buildCutoutFilename("원본 사진.jpg")).toBe("원본 사진-cutout.png");
    expect(buildCutoutFilename("../source.png")).toBe("source-cutout.png");
  });
});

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
