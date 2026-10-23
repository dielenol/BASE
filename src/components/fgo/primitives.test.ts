/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FgoNumber } from "./primitives";

afterEach(cleanup);
describe("FgoNumber editable validation", () => {
  it("preserves invalid and unfinished amounts while reporting validity", () => {
    const validity = vi.fn();
    const change = vi.fn();
    function Harness() {
      const [value, setValue] = useState(10);
      return h(FgoNumber, { label: "계획 수량", value, max: 100, onChange: (next) => { change(next); setValue(next); }, onValidityChange: validity });
    }
    render(h(Harness));
    const field = screen.getByRole("textbox", { name: "계획 수량" });
    fireEvent.change(field, { target: { value: "" } });
    expect(field).toHaveValue("");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(validity).toHaveBeenLastCalledWith(false);
    expect(change).not.toHaveBeenCalled();
    for (const value of ["101", "-1", "1.5"]) {
      fireEvent.change(field, { target: { value } });
      expect(field).toHaveValue(value);
      expect(validity).toHaveBeenLastCalledWith(false);
    }
    expect(screen.getByRole("alert")).toHaveTextContent("0~100 사이의 정수");
    fireEvent.change(field, { target: { value: "99" } });
    expect(change).toHaveBeenLastCalledWith(99);
    expect(validity).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("retains legacy constrained behavior when validation is not requested", () => {
    const change = vi.fn();
    render(h(FgoNumber, { label: "기존 수량", value: 3, max: 9, onChange: change }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "기존 수량" }), { target: { value: "10" } });
    expect(change).not.toHaveBeenCalled();
  });
});
