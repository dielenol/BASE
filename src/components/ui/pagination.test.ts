/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { Pagination } from "@/components/ui/pagination";

afterEach(cleanup);
describe("Pagination", () => {
  it("disables unavailable pages and preserves the caller's filter links", () => {
    render(createElement(Pagination, { page: 1, pageCount: 3, total: 125, label: "작업", hrefForPage: (page) => `/tasks?q=hello&page=${page}` }));
    expect(screen.getByRole("button", { name: "이전" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "다음 페이지" })).toHaveAttribute("href", "/tasks?q=hello&page=2");
    expect(screen.getByText("작업 전체 125개 · 1/3 페이지")).toBeVisible();
  });
  it("exposes only a previous link on the final page", () => {
    render(createElement(Pagination, { page: 3, pageCount: 3, total: 125, hrefForPage: (page) => `/items?page=${page}` }));
    expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "이전 페이지" })).toHaveAttribute("href", "/items?page=2");
  });
});
