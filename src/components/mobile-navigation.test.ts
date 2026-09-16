/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/review" }));
vi.mock("@/components/sign-out-button", () => ({ SignOutButton: () => h("button", null, "로그아웃") }));

import { MobileNavigation } from "@/components/mobile-navigation";

afterEach(cleanup);

describe("MobileNavigation", () => {
  it("keeps the four primary destinations and groups the remaining links without duplicates", () => {
    render(h(MobileNavigation));
    const navigation = screen.getByRole("navigation", { name: "모바일 주 내비게이션" });
    expect(within(navigation).getAllByRole("link").map((link) => link.textContent)).toEqual(["Today", "인박스", "할 일", "캘린더"]);
    const more = within(navigation).getByRole("button", { name: "더보기" });
    expect(more).toHaveAttribute("aria-current", "page");
    fireEvent.click(more);

    const menu = within(screen.getByRole("dialog", { name: "Life OS 메뉴" }));
    for (const [label, links] of [
      ["일과 일정", ["프로젝트", "주간 리뷰"]],
      ["지식과 성장", ["지식", "학습"]],
      ["생활과 취미", ["가계", "게임"]],
    ] as const) {
      const section = within(menu.getByRole("region", { name: label }));
      expect(section.getByRole("heading", { name: label })).toBeVisible();
      expect(section.getAllByRole("link").map((link) => link.textContent)).toEqual(links);
    }
    expect(within(menu.getByRole("group", { name: "유틸리티" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["도구", "설정"]);
    expect(menu.getAllByRole("link")).toHaveLength(8);
    expect(menu.getByRole("link", { name: "주간 리뷰" })).toHaveAttribute("aria-current", "page");
    expect(menu.getByRole("button", { name: "로그아웃" })).toBeVisible();
    fireEvent.click(menu.getByRole("link", { name: "주간 리뷰" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
