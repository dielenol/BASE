/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { ProjectDetail } from "@/components/project-detail";

const { refresh, push, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push }),
}));

vi.mock("sonner", () => ({ toast }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("ProjectDetail task creation", () => {
  it("starts only one request while task creation is already in progress", async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(ProjectDetail, {
      project: {
        id: "project-1",
        name: "테스트 프로젝트",
        description: null,
        status: "active",
        color: "#7c3aed",
        dueOn: null,
        areaId: "area-1",
        areaName: "테스트 영역",
        lastReviewedAt: null,
        reviewIntervalDays: 7,
        createdAt: "2026-07-22T00:00:00.000Z",
        completedTaskCount: 0,
        totalTaskCount: 0,
        openTaskCount: 0,
        tasks: [],
      },
      areas: [],
      timeZone: "Asia/Seoul",
    }));

    fireEvent.change(screen.getByLabelText("프로젝트 작업 제목"), {
      target: { value: "중복 없이 추가할 작업" },
    });
    const form = screen.getByRole("form", { name: "프로젝트 작업 추가" });
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/tasks", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({
        title: "중복 없이 추가할 작업",
        status: "active",
        projectId: "project-1",
        areaId: "area-1",
      }),
    }));

    resolveFetch(new Response("{}", { status: 201 }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });
});
