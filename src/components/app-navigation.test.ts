/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const route = vi.hoisted(() => ({ pathname: "/today" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

import { AppNavigation } from "@/components/app-navigation";

const storageKey = "life-os:navigation:collapsed:v1";

beforeEach(() => {
  localStorage.clear();
  route.pathname = "/today";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AppNavigation", () => {
  it("organizes every destination once with shortcuts and utilities outside collapsible groups", () => {
    render(createElement(AppNavigation));

    for (const [label, links] of [
      ["바로가기", ["Today", "인박스"]],
      ["일과 일정", ["할 일", "프로젝트", "캘린더", "주간 리뷰"]],
      ["지식과 성장", ["지식", "학습"]],
      ["생활과 취미", ["가계", "게임"]],
      ["유틸리티", ["도구", "설정"]],
    ] as const) {
      const group = within(screen.getByRole("group", { name: label }));
      expect(group.getAllByRole("link").map((link) => link.textContent)).toEqual(links);
    }
    expect(screen.getAllByRole("link")).toHaveLength(12);
    expect(screen.getAllByRole("button", { expanded: true })).toHaveLength(3);
  });

  it("links to the game hub and marks it as the current page", () => {
    route.pathname = "/games/notebook";
    render(createElement(AppNavigation));

    const link = screen.getByRole("link", { name: "게임" });
    expect(link).toHaveAttribute("href", "/games");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("remembers collapsed groups across remounts and keeps shortcuts and utilities available", () => {
    const first = render(createElement(AppNavigation));
    fireEvent.click(screen.getByRole("button", { name: "지식과 성장" }));
    fireEvent.click(screen.getByRole("button", { name: "생활과 취미" }));
    expect(screen.queryByRole("link", { name: "지식" })).toBeNull();
    expect(screen.getByRole("link", { name: "Today" })).toBeVisible();
    expect(screen.getByRole("link", { name: "설정" })).toBeVisible();

    first.unmount();
    render(createElement(AppNavigation));
    expect(screen.getByRole("button", { name: "지식과 성장" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: "생활과 취미" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "지식과 성장" }));
    expect(screen.getByRole("link", { name: "지식" })).toBeVisible();
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual(["life"]);
  });

  it("reveals the current group on navigation while allowing manual collapse on the current page", () => {
    localStorage.setItem(storageKey, JSON.stringify(["growth", "life"]));
    const view = render(createElement(AppNavigation));
    route.pathname = "/games/notebook";
    view.rerender(createElement(AppNavigation));
    expect(screen.getByRole("link", { name: "게임" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "지식과 성장" })).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(screen.getByRole("button", { name: "생활과 취미" }));
    expect(screen.queryByRole("link", { name: "게임" })).toBeNull();
    route.pathname = "/games/another-notebook";
    view.rerender(createElement(AppNavigation));
    expect(screen.getByRole("link", { name: "게임" })).toBeVisible();

    route.pathname = "/today";
    view.rerender(createElement(AppNavigation));
    expect(screen.getByRole("button", { name: "생활과 취미" })).toHaveAttribute("aria-expanded", "false");
    route.pathname = "/games/notebook";
    view.rerender(createElement(AppNavigation));
    expect(screen.getByRole("link", { name: "게임" })).toBeVisible();
  });

  it.each(["not-json", "null", '{"life":true}', '["unknown",1]'])("ignores invalid stored preferences: %s", (stored) => {
    localStorage.setItem(storageKey, stored);
    render(createElement(AppNavigation));
    expect(screen.getAllByRole("button", { expanded: true })).toHaveLength(3);
  });

  it("continues to toggle when browser storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    render(createElement(AppNavigation));
    fireEvent.click(screen.getByRole("button", { name: "일과 일정" }));
    expect(screen.getByRole("button", { name: "일과 일정" })).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "일과 일정" }));
    expect(screen.getByRole("link", { name: "할 일" })).toBeVisible();
  });

  it("hydrates the expanded server markup before applying stored preferences", () => {
    localStorage.setItem(storageKey, JSON.stringify(["growth", "life"]));
    const container = document.createElement("div");
    container.innerHTML = renderToString(createElement(AppNavigation));
    document.body.append(container);
    expect(within(container).getByRole("link", { name: "지식" })).toBeVisible();
    const error = vi.spyOn(console, "error");
    render(createElement(AppNavigation), { container, hydrate: true });
    expect(screen.getByRole("button", { name: "지식과 성장" })).toHaveAttribute("aria-expanded", "false");
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ["/learning", "학습", "학습 홈", 10],
    ["/learning/diagnostic", "학습", "시작 준비", 10],
    ["/learning/learn/semantic-html", "학습", "커리큘럼", 10],
    ["/learning/workshops/week-03", "학습", "커리큘럼", 10],
    ["/learning/practice/week-1-semantics", "학습", "커리큘럼", 10],
    ["/learning/coding-tests/arrays/two-sum", "학습", "코딩 테스트", 10],
    ["/learning/assignments/assignment-1", "학습", "과제", 10],
    ["/learning/hardware/glossary", "학습", "컴퓨터 하드웨어", 10],
    ["/learning/career/unit-1", "학습", "이직 준비", 10],
    ["/ledger", "가계", "원장·분석", 5],
    ["/ledger/cards", "가계", "신용카드", 5],
  ] as const)("reveals the section and a single current destination for %s", (pathname, section, current, count) => {
    route.pathname = pathname;
    localStorage.setItem(storageKey, JSON.stringify(["growth", "life"]));
    render(createElement(AppNavigation));

    expect(screen.getByRole("button", { name: `${section} 하위 메뉴` })).toHaveAttribute("aria-expanded", "true");
    const children = within(screen.getByRole("list", { name: `${section} 하위 페이지` }));
    expect(children.getAllByRole("link")).toHaveLength(count);
    expect(screen.getAllByRole("link", { current: "page" })).toEqual([children.getByRole("link", { name: current })]);
    expect(screen.getByRole("link", { name: section })).not.toHaveAttribute("aria-current");
  });

  it("previews subpages with the keyboard without navigating and reveals them again on route changes", async () => {
    const user = userEvent.setup();
    const view = render(createElement(AppNavigation));
    const toggle = screen.getByRole("button", { name: "학습 하위 메뉴" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(toggle).toHaveFocus();
    const children = screen.getByRole("list", { name: "학습 하위 페이지" });
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toContainElement(children);
    expect(screen.getByRole("link", { name: "Today" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("list", { name: "가계 하위 페이지" })).toBeNull();
    await user.keyboard(" ");
    expect(screen.queryByRole("list", { name: "학습 하위 페이지" })).toBeNull();

    route.pathname = "/learning/start";
    view.rerender(createElement(AppNavigation));
    expect(screen.getByRole("link", { name: "시작 준비" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("button", { name: "학습 하위 메뉴" }));
    expect(screen.getByRole("link", { name: "학습" })).toHaveAttribute("aria-current", "page");

    route.pathname = "/learning/roadmap";
    view.rerender(createElement(AppNavigation));
    expect(screen.getByRole("link", { name: "커리큘럼" })).toBeVisible();
    route.pathname = "/ledger/cashflow";
    view.rerender(createElement(AppNavigation));
    expect(screen.queryByRole("list", { name: "학습 하위 페이지" })).toBeNull();
    expect(screen.getByRole("link", { name: "가용현금" })).toHaveAttribute("aria-current", "page");
  });

  it("reopens a manually collapsed submenu when its parent link is selected", () => {
    route.pathname = "/learning";
    render(createElement(AppNavigation));
    fireEvent.click(screen.getByRole("button", { name: "학습 하위 메뉴" }));
    const parent = screen.getByRole("link", { name: "학습" });
    parent.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(parent);
    expect(screen.getByRole("list", { name: "학습 하위 페이지" })).toBeVisible();
  });

  it("does not mistake a shared path prefix for a child destination", () => {
    route.pathname = "/learning/career-other";
    render(createElement(AppNavigation));
    expect(screen.queryByRole("link", { current: "page" })).toBeNull();
    expect(screen.getByRole("list", { name: "학습 하위 페이지" })).toBeVisible();
  });
});
