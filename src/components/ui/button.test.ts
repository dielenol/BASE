/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "@/components/ui/button";

afterEach(cleanup);

describe("Button content size", () => {
  it("lets a labelled multiline action grow without inheriting compact breakpoint heights", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const children = [
      h("span", { key: "title", className: "block" }, "프로젝트 다음 행동 확인"),
      h("span", { key: "description", className: "block" }, "설명을 읽고 이번 주에 진행할 항목을 선택합니다."),
    ];
    const { rerender } = render(h(Button, {
      size: "content",
      variant: "ghost",
      onClick,
      "aria-label": "프로젝트 다음 행동 확인",
    }, ...children));

    const button = screen.getByRole("button", { name: "프로젝트 다음 행동 확인" });
    expect(button).toHaveClass("h-auto", "min-w-0", "whitespace-normal");
    expect(button.className).not.toMatch(/(?:^|\s)(?:\S+:)?h-(?:\d|\[)/);
    expect(screen.getByText("설명을 읽고 이번 주에 진행할 항목을 선택합니다.")).toBeVisible();

    await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledOnce();

    rerender(h(Button, { size: "content", disabled: true, onClick }, ...children));
    expect(button).toBeDisabled();
    await user.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("preserves link semantics when a multiline action uses asChild", () => {
    render(h(Button, { size: "content", variant: "outline", asChild: true },
      h("a", { href: "/ledger?month=2026-09" }, "연결 거래 · 이번 달 고정 지출 내역 · ₩120,000"),
    ));

    const link = screen.getByRole("link", { name: "연결 거래 · 이번 달 고정 지출 내역 · ₩120,000" });
    expect(link).toHaveAttribute("href", "/ledger?month=2026-09");
    expect(link).toHaveClass("h-auto", "whitespace-normal");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each(["default", "xs", "sm", "content", "icon", "icon-xs", "icon-sm", "icon-lg"] as const)(
    "keeps a coarse-pointer hit target with %s sizing",
    (size) => {
      render(h(Button, { size, "aria-label": "항목 추가" }, "+"));
      expect(screen.getByRole("button", { name: "항목 추가" }))
        .toHaveClass("pointer-coarse:min-h-11", "pointer-coarse:min-w-11");
    },
  );
});
