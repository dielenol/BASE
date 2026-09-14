/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it } from "vitest";
import { Progress } from "@/components/ui/progress";

afterEach(cleanup);
it("exposes the same progress value to assistive technology", () => {
  render(createElement(Progress, { value: 35, "aria-label": "월 사용 목표 진행률" }));
  expect(screen.getByRole("progressbar", { name: "월 사용 목표 진행률" })).toHaveAttribute("aria-valuenow", "35");
});
