import { describe, expect, it } from "vitest";

import {
  contentDispositionFilename,
  toolboxOutputName,
  validateToolboxFiles,
} from "@/modules/toolbox/files";

describe("toolbox file policy", () => {
  it("allows supported local images and limits single removal", () => {
    expect(validateToolboxFiles([{ name: "photo.png", size: 1_024, type: "image/png" }], "remove")).toBeNull();
    expect(validateToolboxFiles([
      { name: "one.png", size: 1_024, type: "image/png" },
      { name: "two.png", size: 1_024, type: "image/png" },
    ], "remove")).toContain("최대 1개");
  });

  it("rejects unsupported or oversized files before a request", () => {
    expect(validateToolboxFiles([{ name: "payload.svg", size: 100, type: "image/svg+xml" }], "convert")).toContain("지원하지 않는");
    expect(validateToolboxFiles([{ name: "huge.png", size: 101 * 1024 * 1024, type: "image/png" }], "bulk")).toContain("100MB");
  });

  it("builds result names and decodes response filenames", () => {
    expect(toolboxOutputName("가족 사진.jpg", "bulk", "webp")).toBe("가족 사진-cutout.webp");
    expect(contentDispositionFilename("attachment; filename*=UTF-8''%EA%B2%B0%EA%B3%BC.webp", "fallback.webp")).toBe("결과.webp");
  });
});
