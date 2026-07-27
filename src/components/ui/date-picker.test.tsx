/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DatePicker } from "@/components/ui/date-picker";

afterEach(cleanup);

describe("DatePicker minimum date", () => {
  it("disables dates before the minimum and allows the minimum date", () => {
    const onValueChange = vi.fn();
    render(
      <DatePicker
        ariaLabel="계획일"
        defaultValue="2026-07-28"
        minValue="2026-07-27"
        onValueChange={onValueChange}
      />,
    );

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
});
