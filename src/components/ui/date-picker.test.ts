/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DatePicker } from "@/components/ui/date-picker";

afterEach(cleanup);

describe("DatePicker minimum date", () => {
  it("disables dates before the minimum and allows the minimum date", () => {
    const onValueChange = vi.fn();
    render(createElement(
      DatePicker,
      {
        ariaLabel: "계획일",
        defaultValue: "2026-07-28",
        minValue: "2026-07-27",
        onValueChange,
      },
    ));

    fireEvent.click(screen.getByRole("button", { name: "계획일" }));

    const pastDate = screen.getByRole("button", { name: "2026년 7월 26일 선택" });
    expect(pastDate).toBeDisabled();
    fireEvent.click(pastDate);
    expect(onValueChange).not.toHaveBeenCalled();

    const minimumDate = screen.getByRole("button", { name: "2026년 7월 27일 선택" });
    expect(minimumDate).toBeEnabled();
    fireEvent.click(minimumDate);
    expect(onValueChange).toHaveBeenCalledWith("2026-07-27");
  });

  it("uses the caller's date key for today across browser time zones", () => {
    const onValueChange = vi.fn();
    render(createElement(DatePicker, {
      ariaLabel: "계획일",
      minValue: "2099-01-01",
      todayValue: "2099-01-01",
      onValueChange,
    }));

    fireEvent.click(screen.getByRole("button", { name: "계획일" }));
    const todayButton = screen.getByRole("button", { name: "오늘" });
    expect(todayButton).toBeEnabled();
    fireEvent.click(todayButton);

    expect(onValueChange).toHaveBeenCalledWith("2099-01-01");
  });
});

describe("DatePicker required date", () => {
  it("announces the requirement with valid button ARIA and prevents clearing", () => {
    render(createElement(DatePicker, { ariaLabel: "필수 계획일", required: true, defaultValue: "2026-07-28" }));
    const trigger = screen.getByRole("button", { name: "필수 계획일" });
    expect(trigger).toHaveAttribute("aria-description", "필수 날짜");
    expect(trigger).not.toHaveAttribute("aria-required");
    fireEvent.click(trigger);
    expect(screen.queryByRole("button", { name: "날짜 지우기" })).not.toBeInTheDocument();
  });
});

describe("DatePicker calendar navigation", () => {
  it("jumps directly to a selected year and month", () => {
    render(createElement(DatePicker, { ariaLabel: "거래일", defaultValue: "2026-07-28" }));

    fireEvent.click(screen.getByRole("button", { name: "거래일" }));
    fireEvent.click(screen.getByRole("combobox", { name: "연도 선택" }));
    fireEvent.click(screen.getByRole("option", { name: "2024년" }));

    expect(screen.getByRole("grid", { name: "2024년 7월" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("combobox", { name: "월 선택" }));
    fireEvent.click(screen.getByRole("option", { name: "12월" }));

    expect(screen.getByRole("grid", { name: "2024년 12월" })).toBeInTheDocument();
  }, 10_000);
});
