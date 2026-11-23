/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { captureTask } = vi.hoisted(() => ({ captureTask: vi.fn() }));
const route = vi.hoisted(() => ({ pathname: "/today" }));

vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
vi.mock("@/components/inbox-sync-provider", () => ({ useInboxSync: () => ({ captureTask }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import { QuickAdd } from "@/components/quick-add";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  route.pathname = "/today";
});

describe("QuickAdd", () => {
  it("keeps the floating capture clear of the dedicated chat composer", () => {
    route.pathname = "/chat";
    render(h(QuickAdd));
    expect(screen.queryByRole("button", { name: "인박스에 빠르게 추가" })).not.toBeInTheDocument();
  });

  it("floats above the phone tab bar and leaves the desktop layout to the toolbar", () => {
    render(h(QuickAdd));
    const trigger = screen.getByRole("button", { name: "인박스에 빠르게 추가" });
    expect(trigger).toHaveAttribute("data-quick-add");
    expect(trigger).toHaveClass("fixed", "lg:hidden");
  });

  it("shows a toolbar trigger whose visible text is part of its accessible name", () => {
    render(h(QuickAdd, { variant: "toolbar" }));
    const trigger = screen.getByRole("button", { name: "인박스에 빠르게 추가" });
    expect(trigger).toHaveTextContent("빠르게 추가");
    expect(trigger).not.toHaveAttribute("data-quick-add");
    expect(trigger).not.toHaveClass("fixed");
  });

  it.each(["/games/workspaces/arknights", "/learning/languages/english/1"])("moves the same trigger into %s header and keeps dialog focus and drafts", async (pathname) => {
    const user = userEvent.setup();
    const view = render(h(QuickAdd));
    const trigger = screen.getByRole("button", { name: "인박스에 빠르게 추가" });
    expect(trigger).toHaveClass("fixed");

    route.pathname = pathname;
    view.rerender(h(QuickAdd));
    expect(screen.getByRole("button", { name: "인박스에 빠르게 추가" })).toBe(trigger);
    expect(trigger).not.toHaveClass("fixed");
    expect(trigger).not.toHaveClass("hidden");
    expect(trigger).toHaveClass("size-10", "shrink-0", "lg:hidden");
    await user.click(trigger);
    await user.type(screen.getByRole("textbox", { name: "작업 제목" }), "명일방주 작업 초안");
    expect(trigger).not.toHaveClass("opacity-0");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();

    route.pathname = pathname === "/games/workspaces/arknights" ? `${pathname}/settings` : "/learning/languages-other";
    view.rerender(h(QuickAdd));
    expect(screen.getByRole("button", { name: "인박스에 빠르게 추가" })).toBe(trigger);
    expect(trigger).toHaveClass("fixed");
    await user.click(trigger);
    expect(screen.getByRole("textbox", { name: "작업 제목" })).toHaveValue("명일방주 작업 초안");
  });

  it("captures into the inbox from the toolbar dialog", () => {
    captureTask.mockResolvedValue({ outcome: "created" });
    render(h(QuickAdd, { variant: "toolbar" }));
    fireEvent.click(screen.getByRole("button", { name: "인박스에 빠르게 추가" }));

    const dialog = within(screen.getByRole("dialog", { name: "인박스 빠른 추가" }));
    fireEvent.change(dialog.getByLabelText("작업 제목"), { target: { value: "우유 사기" } });
    fireEvent.click(dialog.getByRole("button", { name: "인박스에 추가" }));
    expect(captureTask).toHaveBeenCalledWith("우유 사기");
  });
});
