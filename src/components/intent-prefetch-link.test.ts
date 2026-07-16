/** @vitest-environment jsdom */

import { fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";

import { IntentPrefetchLink } from "@/components/intent-prefetch-link";

describe("IntentPrefetchLink", () => {
  it("upgrades automatic prefetching to a full route after pointer intent", () => {
    render(createElement(IntentPrefetchLink, { href: "/inbox" }, "인박스"));
    const link = screen.getByRole("link", { name: "인박스" });

    expect(link.getAttribute("data-prefetch-mode")).toBe("auto");
    fireEvent.mouseEnter(link);
    fireEvent.focus(link);

    expect(link.getAttribute("data-prefetch-mode")).toBe("full");
  });
});
