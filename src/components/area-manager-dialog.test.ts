/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { AreaManagerDialog } from "@/components/area-manager-dialog";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("sonner", () => ({ toast }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("AreaManagerDialog area creation", () => {
  it("closes the dialog and resets creation fields after success", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      area: { id: "area-1", name: "건강", color: "#2563eb" },
    }), {
      status: 201,
      headers: { "content-type": "application/json" },
    })));
    render(createElement(AreaManagerDialog, { areas: [] }));

    fireEvent.click(screen.getByRole("button", { name: "영역 관리" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("새 영역 이름"), {
      target: { value: "건강" },
    });
    fireEvent.change(within(dialog).getByLabelText("새 영역 색상"), {
      target: { value: "#2563eb" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "추가" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("영역을 만들었습니다.");
    expect(refresh).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "영역 관리" }));
    const reopenedDialog = await screen.findByRole("dialog");
    expect(within(reopenedDialog).getByLabelText("새 영역 이름")).toHaveValue("");
    expect(within(reopenedDialog).getByLabelText("새 영역 색상")).toHaveValue("#7c3aed");
  });

  it("keeps the dialog and entered name open after failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", {
      status: 400,
      headers: { "content-type": "application/json" },
    })));
    render(createElement(AreaManagerDialog, { areas: [] }));

    fireEvent.click(screen.getByRole("button", { name: "영역 관리" }));
    const dialog = await screen.findByRole("dialog");
    const nameInput = within(dialog).getByLabelText("새 영역 이름");
    fireEvent.change(nameInput, { target: { value: "건강" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "추가" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("영역을 만들지 못했습니다."));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(nameInput).toHaveValue("건강");
    expect(refresh).not.toHaveBeenCalled();
  });
});
