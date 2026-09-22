/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Input } from "@/components/ui/input";

afterEach(cleanup);

describe("Input number formatting", () => {
  it.each(["text", "number"])("keeps %s inputs touchable above the compact breakpoint", (type) => {
    render(createElement(Input, { "aria-label": "입력", type }));
    expect(screen.getByLabelText("입력")).toHaveClass("sm:h-8", "pointer-coarse:min-h-11");
  });

  it("keeps native number behavior when a thousand value is not valid", () => {
    render(createElement(Input, {
      "aria-label": "반복 간격",
      type: "number",
      min: 1,
      max: 52,
      value: 2,
      readOnly: true,
    }));

    const input = screen.getByLabelText("반복 간격");
    expect(input).toHaveAttribute("type", "number");
    expect(input).toHaveValue(2);
  });

  it("shows thousand separators while submitting the raw number", () => {
    render(createElement(
      "form",
      { "data-testid": "form" },
      createElement("label", { htmlFor: "amount" }, "금액"),
      createElement(Input, {
        id: "amount",
        name: "amount",
        type: "number",
        defaultValue: 1_234_567,
      }),
    ));

    const input = screen.getByLabelText("금액");
    expect(input).toHaveValue("1,234,567");

    fireEvent.change(input, { target: { value: "9,876,543" } });

    expect(input).toHaveValue("9,876,543");
    const form = screen.getByTestId("form") as HTMLFormElement;
    expect(new FormData(form).get("amount")).toBe("9876543");
  });

  it("passes an unformatted value to existing change handlers", () => {
    const handleChange = vi.fn();
    render(createElement(Input, {
      "aria-label": "예산",
      type: "number",
      defaultValue: 1_000,
      onChange: (event) => handleChange(event.target.value),
    }));

    fireEvent.change(screen.getByLabelText("예산"), {
      target: { value: "12,345" },
    });

    expect(handleChange).toHaveBeenCalledWith("12345");
  });

  it("preserves decimal and negative values and resets with its form", () => {
    render(createElement(
      "form",
      { "data-testid": "form" },
      createElement(Input, {
        "aria-label": "증감액",
        name: "balance",
        type: "number",
        step: "0.001",
        defaultValue: -12_345.5,
      }),
    ));

    const input = screen.getByLabelText("증감액");
    expect(input).toHaveValue("-12,345.5");

    fireEvent.change(input, { target: { value: "-9,876.125" } });
    expect(input).toHaveValue("-9,876.125");

    fireEvent.reset(screen.getByTestId("form"));
    expect(input).toHaveValue("-12,345.5");
  });
});
