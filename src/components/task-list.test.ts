/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { TaskList } from "@/components/task-list";
import type { TaskSummary } from "@/modules/tasks/types";

const { refresh, taskDetailSheet, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  taskDetailSheet: vi.fn((props: unknown) => {
    void props;
    return null;
  }),
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/components/task-detail-sheet", () => ({
  TaskDetailSheet: taskDetailSheet,
}));

vi.mock("sonner", () => ({ toast }));

const task: TaskSummary = {
  id: "task-1",
  title: "팰월드 할 일 리스트업",
  notes: "상세 화면에서 확인할 메모",
  status: "active",
  priority: 0,
  plannedOn: null,
  dueOn: null,
  durationMinutes: null,
  waitingFor: null,
  projectId: "project-1",
  projectName: "팰 월드 프로젝트",
  projectColor: "#2563eb",
  areaId: null,
  areaName: null,
  parentTaskId: null,
  seriesId: null,
  seriesOccurrenceAt: null,
  carryoverDays: 0,
  position: 0,
  completedAt: null,
  deletedAt: null,
  createdAt: "2026-07-22T00:00:00.000Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("TaskList row actions", () => {
  it("opens task details from the text area with pointer and keyboard affordances", () => {
    render(createElement(TaskList, { tasks: [task] }));

    const contentTrigger = screen.getByRole("button", {
      name: `${task.title} 상세 화면 열기`,
    });
    expect(contentTrigger).toHaveClass("cursor-pointer");
    expect(contentTrigger).toHaveAttribute("tabindex", "0");

    fireEvent.click(screen.getByText(task.title));

    const detailProps = taskDetailSheet.mock.calls.at(-1)?.[0] as {
      open: boolean;
      task: TaskSummary;
    };
    expect(detailProps).toEqual(expect.objectContaining({ open: true, task }));
    expect(screen.getByRole("button", { name: `${task.title} 상세 열기` }))
      .toHaveClass("cursor-pointer");
  });

  it("keeps bulk selection separate and completes a task from the right action", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskList, { tasks: [task], selectable: true }));

    const bulkCheckbox = screen.getByRole("checkbox", {
      name: `${task.title} 일괄 작업 선택`,
    });
    expect(bulkCheckbox).toHaveClass("cursor-pointer");
    expect(screen.queryByRole("checkbox", { name: `${task.title} 완료 상태` }))
      .not.toBeInTheDocument();

    const completionButton = screen.getByRole("button", {
      name: `${task.title} 완료 처리`,
    });
    expect(completionButton).toHaveClass("cursor-pointer");
    fireEvent.click(completionButton);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/tasks/${task.id}`, expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ status: "done" }),
    }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: `${task.title} 완료 취소` }))
        .toBeInTheDocument();
      expect(toast.success).toHaveBeenCalledWith("작업을 완료했습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("releases the pending state after a network failure and allows retry", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch internal-host"))
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskList, { tasks: [task] }));

    fireEvent.click(screen.getByRole("button", {
      name: `${task.title} 완료 처리`,
    }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
      expect(screen.getByRole("button", { name: `${task.title} 완료 처리` })).toBeEnabled();
    });
    expect(refresh).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", {
      name: `${task.title} 완료 처리`,
    }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("작업을 완료했습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sorts completed history by completion time and reopens an item", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const older = {
      ...task,
      id: "completed-older",
      title: "먼저 완료한 일",
      status: "done" as const,
      completedAt: "2026-07-21T01:00:00.000Z",
    };
    const newer = {
      ...task,
      id: "completed-newer",
      title: "나중에 완료한 일",
      status: "done" as const,
      seriesId: "series-1",
      completedAt: "2026-07-22T01:00:00.000Z",
    };
    render(createElement(TaskList, {
      tasks: [older, newer],
      sortBy: "completed",
      timeZone: "Asia/Seoul",
    }));

    expect(
      screen.getAllByRole("button", { name: /상세 화면 열기/ })
        .map((element) => element.getAttribute("aria-label")),
    ).toEqual([
      `${newer.title} 상세 화면 열기`,
      `${older.title} 상세 화면 열기`,
    ]);

    fireEvent.click(screen.getByRole("button", {
      name: `${newer.title} 완료 취소`,
    }));

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/v1/tasks/${newer.id}`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "active" }),
      }),
    );
    await waitFor(() => {
      expect(toast.success)
        .toHaveBeenCalledWith("작업을 진행 상태로 되돌렸습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("marks recurring tasks in the row metadata", () => {
    render(createElement(TaskList, {
      tasks: [{ ...task, seriesId: "series-1", carryoverDays: 2 }],
    }));

    expect(screen.getByTitle("반복 작업")).toHaveTextContent("반복");
    expect(screen.getByTitle("이월된 반복 작업")).toHaveTextContent("2일 이월");
  });

  it("distinguishes the area from the project with a compact tag", () => {
    render(createElement(TaskList, {
      tasks: [{ ...task, areaId: "area-1", areaName: "게임" }],
    }));

    const areaTag = screen.getByLabelText("영역 게임");
    expect(areaTag).toHaveAttribute("data-slot", "badge");
    expect(areaTag).toHaveAttribute("data-variant", "secondary");
    expect(areaTag).toHaveTextContent("게임");
    expect(screen.getByText(task.projectName!)).not.toHaveAttribute("data-slot", "badge");
  });
});
