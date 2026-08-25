/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { KnowledgeIcon } from "@/components/knowledge-icon";

describe("KnowledgeIcon", () => {
  it("shows the complete uploaded image without cropping it", () => {
    render(createElement(KnowledgeIcon, {
      assetId: "asset-1",
      alt: "업로드 아이콘",
      className: "size-8 rounded-md",
    }));

    const icon = screen.getByRole("img", { name: "업로드 아이콘" });
    expect(icon).toHaveClass("object-contain");
    expect(icon).not.toHaveClass("object-cover");
  });
});
