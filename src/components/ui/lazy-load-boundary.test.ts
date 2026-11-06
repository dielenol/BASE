/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { LazyLoadBoundary } from "@/components/ui/lazy-load-boundary";

afterEach(cleanup);

it("keeps surrounding content when the lazy surface throws", () => {
  function FailedSurface(): never {
    throw new Error("Conversation script unavailable");
  }

  render(h("main", null,
    h("h1", null, "오늘 일정"),
    h(LazyLoadBoundary, { label: "BASE와 대화", children: h(FailedSurface) }),
  ), { onCaughtError: vi.fn() });

  expect(screen.getByRole("heading", { name: "오늘 일정" })).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("BASE와 대화 화면을 열려면 페이지를 새로고침해 주세요.");
  expect(screen.getByRole("button", { name: "페이지 새로고침" })).toBeEnabled();
});
