/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { PaginationControls } from "./pagination-controls";
afterEach(cleanup);
it("changes local pages without links and bounds empty results", () => {
  const onPageChange = vi.fn();
  const view = render(createElement(PaginationControls, { page: 1, pageCount: 3, total: 50, label: "도감", onPageChange }));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("button", { name: "도감 이전 페이지" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "도감 다음 페이지" }));
  expect(onPageChange).toHaveBeenCalledWith(2);
  view.rerender(createElement(PaginationControls, { page: 3, pageCount: 0, total: 0, label: "도감", onPageChange }));
  expect(screen.getByRole("status")).toHaveTextContent("0개 · 1/1 페이지");
  expect(screen.getByRole("button", { name: "도감 다음 페이지" })).toBeDisabled();
});
