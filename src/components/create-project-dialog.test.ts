/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { CreateProjectDialog } from "@/components/create-project-dialog";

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

describe("CreateProjectDialog area creation", () => {
  it("creates and selects a new area before creating the project", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (input === "/api/v1/areas") {
        return new Response(JSON.stringify({
          area: { id: "9fb7c13c-7e55-4bb5-9b4d-2e6df50d53dc", name: "건강", color: "#16a34a" },
        }), {
          status: 201,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ project: { id: "project-1" } }), {
        status: 201,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(CreateProjectDialog, { areas: [] }));

    fireEvent.click(screen.getByRole("button", { name: "프로젝트" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "새 영역 추가" }));
    fireEvent.change(within(dialog).getByLabelText("새 영역 이름"), {
      target: { value: "건강" },
    });
    fireEvent.change(within(dialog).getByLabelText("새 영역 색상"), {
      target: { value: "#16a34a" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "추가" }));

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("영역을 추가하고 선택했습니다."));
    await waitFor(() => expect(within(dialog).getByRole("combobox", { name: "영역" })).toHaveTextContent("건강"));

    fireEvent.change(within(dialog).getByLabelText("이름"), {
      target: { value: "주 3회 운동" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "대표 아이콘: 운동" }));
    expect(within(dialog).getByRole("button", { name: "대표 아이콘: 운동" }))
      .toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(dialog).getByRole("button", { name: "만들기" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/projects", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        name: "주 3회 운동",
        description: null,
        areaId: "9fb7c13c-7e55-4bb5-9b4d-2e6df50d53dc",
        dueOn: null,
        color: "#2563eb",
        icon: "fitness",
        reviewIntervalDays: 7,
      }),
    }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("프로젝트를 만들었습니다.");
  });

  it("keeps the inline area form open when area creation fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", {
      status: 400,
      headers: { "content-type": "application/json" },
    })));
    render(createElement(CreateProjectDialog, { areas: [] }));

    fireEvent.click(screen.getByRole("button", { name: "프로젝트" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "새 영역 추가" }));
    const nameInput = within(dialog).getByLabelText("새 영역 이름");
    fireEvent.change(nameInput, { target: { value: "건강" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "추가" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("영역을 만들지 못했습니다."));
    expect(nameInput).toHaveValue("건강");
    expect(within(dialog).getByRole("button", { name: "추가 취소" })).toBeInTheDocument();
  });
});
