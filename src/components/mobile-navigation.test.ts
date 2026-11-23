/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = vi.hoisted(() => ({ pathname: "/review" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname, useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/sign-out-button", () => ({ SignOutButton: () => h("button", null, "로그아웃") }));

import { MobileNavigation } from "@/components/mobile-navigation";

afterEach(cleanup);
beforeEach(() => { route.pathname = "/review"; });

describe("MobileNavigation", () => {
  it("opens the dedicated chat from shortcuts and marks it as the current page", () => {
    route.pathname = "/chat";
    render(h(MobileNavigation));
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    const chat = menu.getByRole("link", { name: "BASE 대화" });
    expect(chat).toHaveAttribute("href", "/chat");
    expect(menu.getAllByRole("link", { current: "page" })).toEqual([chat]);
    fireEvent.click(chat);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["/games", "게임 허브"],
    ["/games/notebooks", "게임 노트북"],
    ["/games/workspaces/arknights", "명일방주"],
    ["/games/notebook/pages/home", "나의 노트북"],
  ])("distinguishes game workspaces and legacy notebooks at %s", (pathname, current) => {
    route.pathname = pathname;
    render(h(MobileNavigation, { games: [{ id: "notebook", name: "나의 노트북" }] }));
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    const children = within(menu.getByRole("list", { name: "게임 하위 페이지" }));
    expect(children.getAllByRole("link")).toHaveLength(9);
    expect(children.getByRole("link", { name: "게임 허브" })).toHaveAttribute("href", "/games");
    expect(children.getByRole("link", { name: "게임 노트북" })).toHaveAttribute("href", "/games/notebooks");
    expect(children.getByRole("link", { name: "나의 노트북" })).toHaveAttribute("href", "/games/notebook");
    expect(menu.getAllByRole("link", { current: "page" })).toEqual([children.getByRole("link", { name: current })]);
    expect(children.getByRole("link", { name: current })).toHaveFocus();
  });

  it("keeps the four primary destinations and groups the remaining links without duplicates", () => {
    render(h(MobileNavigation));
    const navigation = screen.getByRole("navigation", { name: "모바일 주 내비게이션" });
    expect(within(navigation).getAllByRole("link").map((link) => link.textContent)).toEqual(["Today", "인박스", "할 일", "캘린더"]);
    const more = within(navigation).getByRole("button", { name: "더보기" });
    expect(more).toHaveAttribute("aria-current", "page");
    expect(more).toHaveAttribute("data-size", "content");
    expect(more).not.toHaveClass("sm:h-8");
    fireEvent.click(more);

    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    for (const [label, links] of [
      ["바로가기", ["Today", "인박스", "BASE 대화"]],
      ["일과 일정", ["할 일", "프로젝트", "캘린더", "계획 지원", "주간 리뷰"]],
      ["지식과 성장", ["목표", "습관", "지식", "학습", "커리어"]],
      ["생활과 취미", ["생활 리포트", "가계", "게임"]],
    ] as const) {
      const section = within(menu.getByRole("region", { name: label }));
      expect(section.getByRole("heading", { name: label })).toBeVisible();
      expect(section.getAllByRole("link").filter((link) => !link.closest("li")).map((link) => link.textContent)).toEqual(links);
    }
    expect(within(menu.getByRole("group", { name: "유틸리티" })).getAllByRole("link").map((link) => link.textContent)).toEqual(["도구", "설정"]);
    expect(menu.getAllByRole("link").filter((link) => !link.closest("li"))).toHaveLength(18);
    expect(menu.getByRole("link", { name: "이번 주 리뷰" })).toHaveAttribute("aria-current", "page");
    expect(menu.getByRole("button", { name: "로그아웃" })).toBeVisible();
    fireEvent.click(menu.getByRole("link", { name: "주간 리뷰" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reveals career management in the growth menu and focuses its overview", () => {
    route.pathname = "/career";
    render(h(MobileNavigation));
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    const children = within(menu.getByRole("list", { name: "커리어 하위 페이지" }));
    expect(children.getAllByRole("link")).toHaveLength(5);
    expect(children.getByRole("link", { name: "경력 자료" })).toHaveAttribute("href", "/career?tab=profile");
    expect(children.getByRole("link", { name: "이력서" })).toHaveAttribute("href", "/career?tab=resumes");
    expect(children.getByRole("link", { name: "포트폴리오" })).toHaveAttribute("href", "/career?tab=portfolio");
    expect(children.getByRole("link", { name: "지원 현황" })).toHaveAttribute("href", "/career?tab=applications");
    const overview = children.getByRole("link", { name: "개요" });
    expect(menu.getAllByRole("link", { current: "page" })).toEqual([overview]);
    expect(overview).toHaveFocus();
  });

  it("reveals the current learning section and closes the sheet after choosing a child", () => {
    route.pathname = "/learning/assignments/assignment-1";
    render(h(MobileNavigation));
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    expect(menu.getByRole("button", { name: "학습 하위 메뉴" })).toHaveAttribute("aria-expanded", "true");
    const children = within(menu.getByRole("list", { name: "학습 하위 페이지" }));
    expect(children.getAllByRole("link")).toHaveLength(11);
    expect(menu.getAllByRole("link", { current: "page" })).toEqual([children.getByRole("link", { name: "과제" })]);
    expect(children.getByRole("link", { name: "과제" })).toHaveFocus();
    fireEvent.click(children.getByRole("link", { name: "학습 설정" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("reveals recovery as the single current settings destination and focuses it", () => {
    route.pathname = "/settings/recovery";
    render(h(MobileNavigation));
    const more = screen.getByRole("button", { name: "더보기" });
    expect(more).toHaveAttribute("aria-current", "page");
    fireEvent.click(more);
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    const children = within(menu.getByRole("list", { name: "설정 하위 페이지" }));
    expect(children.getAllByRole("link")).toHaveLength(9);
    const recovery = children.getByRole("link", { name: "복구함" });
    expect(recovery).toHaveAttribute("href", "/settings/recovery");
    expect(menu.getAllByRole("link", { current: "page" })).toEqual([recovery]);
    expect(recovery).toHaveFocus();
    fireEvent.click(recovery);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers task and calendar subpages from the more menu too", () => {
    render(h(MobileNavigation));
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    fireEvent.click(menu.getByRole("button", { name: "할 일 하위 메뉴" }));
    expect(menu.getByRole("link", { name: "루틴" })).toHaveAttribute("href", "/tasks?view=routines");
    fireEvent.click(menu.getByRole("button", { name: "캘린더 하위 메뉴" }));
    expect(menu.getByRole("link", { name: "월" })).toHaveAttribute("href", "/calendar?view=month");
  });

  it("opens an inactive section without dismissing the menu or selecting its home", () => {
    render(h(MobileNavigation));
    fireEvent.click(screen.getByRole("button", { name: "더보기" }));
    const menu = within(screen.getByRole("dialog", { name: "BASE 메뉴" }));
    fireEvent.click(menu.getByRole("button", { name: "가계 하위 메뉴" }));
    expect(menu.getByRole("list", { name: "가계 하위 페이지" })).toBeVisible();
    expect(menu.getByRole("link", { name: "이번 주 리뷰" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(menu.getByRole("link", { name: "신용카드" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
