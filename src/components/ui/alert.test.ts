/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { Alert, AlertTitle } from "@/components/ui/alert";

afterEach(cleanup);

describe("Alert", () => {
  it("keeps its border on the page and trades it for a fill inside a card", () => {
    render(h(Alert, { variant: "destructive" }, h(AlertTitle, null, "연결하지 못했습니다")));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("border", "in-data-[slot=card]:border-transparent", "in-data-[slot=card]:bg-muted/50");
  });

  it("lets a caller replace the in-card fill", () => {
    render(h(Alert, { className: "in-data-[slot=card]:bg-transparent" }, h(AlertTitle, null, "복원 계획")));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveClass("in-data-[slot=card]:bg-transparent");
    expect(alert).not.toHaveClass("in-data-[slot=card]:bg-muted/50");
  });
});
