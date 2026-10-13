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

vi.mock("@/components/related-knowledge", () => ({ RelatedKnowledge: () => null }));

vi.mock("sonner", () => ({ toast }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const project = {
  id: "project-1",
  name: "테스트 프로젝트",
  description: null,
  status: "active" as const,
  color: "#7c3aed",
  icon: "code" as const,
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
};

describe("ProjectDetail", () => {
  it("starts only one request while task creation is already in progress", async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(ProjectDetail, {
      project,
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

  it("updates the representative icon and reflects it in the header preview", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(ProjectDetail, {
      project,
      areas: [{ id: "area-1", name: "테스트 영역" }],
      timeZone: "Asia/Seoul",
    }));

    const header = screen.getByRole("banner");
    expect(header.querySelector('[data-project-icon="code"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "대표 아이콘: 목표" }));
    expect(screen.getByRole("button", { name: "대표 아이콘: 목표" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(header.querySelector('[data-project-icon="target"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/projects/project-1", expect.objectContaining({
      method: "PATCH",
      body: expect.stringContaining('"icon":"target"'),
    }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("프로젝트를 저장했습니다."));
  });
});

it("keeps a rejected pause out of the next save payload and updates only after success", async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ message: "보류 실패" }), { status: 500, headers: { "content-type": "application/json" } }))
    .mockImplementation(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  render(createElement(ProjectDetail, { project, areas: [], timeZone: "Asia/Seoul" }));
  fireEvent.click(screen.getByRole("button", { name: "보류" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("프로젝트를 변경하지 못했습니다."));
  await waitFor(() => expect(screen.getByRole("button", { name: "보류" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: /^저장$/ }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).status).toBe("active");
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  // refresh is called inside the transition; wait for the actual control to become interactive.
  await waitFor(() => expect(screen.getByRole("button", { name: "보류" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "보류" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  await waitFor(() => expect(screen.getByRole("button", { name: "재개" })).toBeEnabled());
});
