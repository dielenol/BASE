/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/games" }));

import { AppNavigation } from "@/components/app-navigation";

describe("AppNavigation", () => {
  it("links to the game hub and marks it as the current page", () => {
    render(createElement(AppNavigation));

    const link = screen.getByRole("link", { name: "게임" });
    expect(link).toHaveAttribute("href", "/games");
    expect(link).toHaveAttribute("aria-current", "page");
  });
});
