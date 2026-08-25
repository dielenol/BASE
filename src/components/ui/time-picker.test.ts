/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TimePicker } from "@/components/ui/time-picker";

afterEach(cleanup);

describe("TimePicker", () => {
  it("selects a site-styled time and submits its HH:mm value", () => {
    const onValueChange = vi.fn();
    render(createElement(
      "form",
      { "aria-label": "시간 선택기 테스트" },
      createElement(TimePicker, {
        name: "alarmTime",
        ariaLabel: "알람 시각",
        defaultValue: "14:00",
        minuteStep: 5,
        onValueChange,
        required: true,
      }),
    ));

    expect(screen.getByRole("button", { name: "알람 시각" })).toHaveTextContent("오후 2:00");
    fireEvent.click(screen.getByRole("button", { name: "알람 시각" }));
    fireEvent.click(screen.getByRole("combobox", { name: "알람 시각 시" }));
    fireEvent.click(screen.getByRole("option", { name: "오전 10시" }));
    fireEvent.click(screen.getByRole("combobox", { name: "알람 시각 분" }));
    fireEvent.click(screen.getByRole("option", { name: "05분" }));
    fireEvent.click(screen.getByRole("button", { name: "알람 시각 적용" }));

    expect(onValueChange).toHaveBeenCalledWith("10:05");
    expect(screen.getByRole("button", { name: "알람 시각" })).toHaveTextContent("오전 10:05");
    expect(new FormData(screen.getByRole("form") as HTMLFormElement).get("alarmTime"))
      .toBe("10:05");
  });

  it("limits options to the configured range and minute step", () => {
    render(createElement(TimePicker, {
      ariaLabel: "시작 시간",
      defaultValue: "10:30",
      minValue: "06:00",
      maxValue: "23:30",
      minuteStep: 30,
      required: true,
    }));

    fireEvent.click(screen.getByRole("button", { name: "시작 시간" }));
    fireEvent.click(screen.getByRole("combobox", { name: "시작 시간 시" }));

    expect(screen.queryByRole("option", { name: "오전 5시" })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "오전 6시" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "오후 11시" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("option", { name: "오후 11시" }));
    fireEvent.click(screen.getByRole("combobox", { name: "시작 시간 분" }));
    expect(screen.getByRole("option", { name: "00분" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "30분" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "15분" })).not.toBeInTheDocument();
  });

  it("blocks form validation until a required time is selected", () => {
    render(createElement(
      "form",
      { "aria-label": "필수 시간 테스트" },
      createElement(TimePicker, {
        name: "requiredTime",
        ariaLabel: "필수 시간",
        required: true,
      }),
    ));

    const form = screen.getByRole("form") as HTMLFormElement;
    let valid = true;
    act(() => {
      valid = form.checkValidity();
    });
    expect(valid).toBe(false);
    expect(screen.getByRole("button", { name: "필수 시간" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("dialog", { name: "필수 시간 선택" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "필수 시간 시" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "필수 시간 적용" }));

    expect(form.checkValidity()).toBe(true);
    expect(screen.getByRole("button", { name: "필수 시간" })).not.toHaveAttribute("aria-invalid");
    expect(new FormData(form).get("requiredTime")).toBe("00:00");
  });
});
