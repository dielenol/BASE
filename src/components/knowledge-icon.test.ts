/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { KnowledgeIcon } from "@/components/knowledge-icon";
import { KNOWLEDGE_ICON_PRESETS } from "@/components/knowledge-icon-catalog";

afterEach(cleanup);

describe("KnowledgeIcon", () => {
  it("shows the complete uploaded image in preference to a saved SVG", () => {
    render(createElement(KnowledgeIcon, {
      assetId: "asset-1",
      text: "svg:book",
      alt: "업로드 아이콘",
      className: "size-8 rounded-md",
    }));

    const icon = screen.getByRole("img", { name: "업로드 아이콘" });
    expect(icon).toHaveClass("object-contain");
    expect(icon).not.toHaveClass("object-cover");
    expect(icon).toHaveAttribute("src", "/api/v1/knowledge/assets/asset-1");
    expect(icon).not.toHaveAttribute("data-knowledge-icon");
  });

  it("renders a known preset as an inline SVG with the requested dimensions", () => {
    render(createElement(KnowledgeIcon, {
      text: "svg:book",
      alt: "독서",
      className: "size-8",
    }));

    const icon = screen.getByRole("img", { name: "독서" });
    expect(icon.tagName).toBe("svg");
    expect(icon).toHaveAttribute("data-knowledge-icon", "svg:book");
    expect(icon).toHaveClass("size-8");
    expect(screen.queryByText("svg:book")).not.toBeInTheDocument();
  });

  it.each([
    "📚", "메모", "<svg>", "<img src=x>", "svg:unknown", "svg:constructor", "svg:todo",
  ])("renders legacy value %s as plain text", (text) => {
    const { container } = render(createElement(KnowledgeIcon, { text, fallback: "기본 아이콘" }));

    expect(container).toHaveTextContent(text);
    expect(container.querySelector("*")).toBeNull();
  });

  it.each([null, ""])("uses the fallback for %s", (text) => {
    render(createElement(KnowledgeIcon, { text, fallback: createElement("span", null, "기본 아이콘") }));

    expect(screen.getByText("기본 아이콘")).toBeVisible();
  });

  it("assigns unique SVG values that fit the saved icon field", () => {
    const values = KNOWLEDGE_ICON_PRESETS.map(({ value }) => value);

    expect(new Set(values).size).toBe(values.length);
    for (const value of values) {
      expect(value).toMatch(/^svg:[a-z]+$/);
      expect(value.length).toBeLessThanOrEqual(16);
    }
  });
});
