/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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
