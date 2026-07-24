/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import AppError from "@/app/(app)/error";
import NotFound from "@/app/not-found";

afterEach(cleanup);

describe("public error pages", () => {
  it("hides internal errors and exposes recovery actions", () => {
    const retry = vi.fn();

    render(createElement(AppError, {
      error: new Error("postgresql://secret-user:secret-password@internal"),
      unstable_retry: retry,
    }));

    expect(screen.getByRole("heading", { name: "화면을 불러오지 못했습니다" })).toBeInTheDocument();
    expect(screen.queryByText(/secret-password/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "오늘로 이동" })).toHaveAttribute("href", "/today");
    expect(screen.getByRole("link", { name: "설정" })).toHaveAttribute("href", "/settings");

    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("renders a Korean 404 with safe destinations", () => {
    render(createElement(NotFound));

    expect(screen.getByRole("heading", { name: "페이지를 찾을 수 없습니다" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "오늘로 이동" })).toHaveAttribute("href", "/today");
    expect(screen.getByRole("link", { name: "인박스로 이동" })).toHaveAttribute("href", "/inbox");
  });
});
