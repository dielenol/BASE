/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { TodayPlanner } from "@/components/today-planner";
import type { TodayTaskSummary } from "@/modules/tasks/types";

const { refresh, toast } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/components/task-detail-sheet", () => ({
  TaskDetailSheet: ({
    task,
    open,
    onSubtasksChange,
  }: {
    task: TodayTaskSummary;
    open?: boolean;
    onSubtasksChange?: (children: TodayTaskSummary["children"]) => void;
  }) => open ? createElement(
    "div",
    null,
    createElement("span", null, `상세 패널: ${task.title}`),
    createElement("button", {
      type: "button",
      onClick: () => onSubtasksChange?.([
        ...task.children,
        {
          ...task.children[0],
          id: "new-routine-child",
          title: "새로 추가한 루틴 항목",
        },
      ]),
    }, "하위 작업 갱신 시뮬레이션"),
  ) : null,
}));

vi.mock("sonner", () => ({ toast }));

const routine: TodayTaskSummary = {
  id: "routine-root",
  title: "운동 루틴",
  notes: null,
  status: "active",
  priority: 0,
  plannedOn: "2026-07-22",
  dueOn: null,
  durationMinutes: 30,
  waitingFor: null,
  projectId: null,
  projectName: null,
  projectColor: null,
  areaId: null,
  areaName: null,
  parentTaskId: null,
  seriesId: "series-1",
  seriesOccurrenceAt: "2026-07-20T00:00:00.000Z",
  carryoverDays: 2,
  position: 0,
  completedAt: null,
  deletedAt: null,
  createdAt: "2026-07-20T00:00:00.000Z",
  children: [{
    id: "routine-child",
    title: "턱걸이 + 딥스",
    notes: null,
    status: "active",
    priority: 0,
    plannedOn: null,
    dueOn: null,
    durationMinutes: null,
    waitingFor: null,
    projectId: null,
    projectName: null,
    projectColor: null,
    areaId: null,
    areaName: null,
    parentTaskId: "routine-root",
    seriesId: "series-1",
    seriesOccurrenceAt: "2026-07-20T00:00:00.000Z",
    carryoverDays: 0,
    position: 0,
    completedAt: null,
    deletedAt: null,
    createdAt: "2026-07-20T00:00:00.000Z",
    children: [],
  }],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("TodayPlanner routines", () => {
  it("updates the routine list when task detail reports a newly added item", () => {
    render(createElement(TodayPlanner, {
      tasks: [routine],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    fireEvent.click(screen.getByRole("button", {
      name: "운동 루틴 상세 열기",
    }));
    expect(screen.getByText("상세 패널: 운동 루틴")).toBeInTheDocument();
    expect(screen.queryByText("새로 추가한 루틴 항목")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", {
      name: "하위 작업 갱신 시뮬레이션",
    }));

    expect(screen.getByText("새로 추가한 루틴 항목")).toBeInTheDocument();
    expect(screen.getByText("상세 패널: 운동 루틴")).toBeInTheDocument();
  });

  it("opens task detail from the row while keeping task controls independent", () => {
    const manualTask: TodayTaskSummary = {
      ...routine,
      id: "manual-task",
      title: "일반 작업",
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      children: [],
    };

    render(createElement(TodayPlanner, {
      tasks: [manualTask],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    fireEvent.click(screen.getByRole("button", { name: "빈 시간 배치" }));

    expect(toast.error).toHaveBeenCalledWith(
      "남은 빈 시간이 부족합니다. Calendar에서 직접 조정해주세요.",
    );
    expect(screen.queryByText("상세 패널: 일반 작업")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", {
      name: "일반 작업 상세 열기",
    }));

    expect(screen.getByText("상세 패널: 일반 작업")).toBeInTheDocument();
    expect(screen.getByRole("button", {
      name: "일반 작업 순서 변경",
    })).toHaveAttribute("title", "끌어서 순서 변경");
    expect(screen.queryByRole("button", { name: "상세" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "일반 작업 위로" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "일반 작업 아래로" })).not.toBeInTheDocument();
  });

  it("offers an eight-second undo action after completing a task", async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () => Response.json({ task: {} }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const manualTask: TodayTaskSummary = {
      ...routine,
      id: "manual-task",
      title: "일반 작업",
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      children: [],
    };

    render(createElement(TodayPlanner, {
      tasks: [manualTask],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    fireEvent.click(screen.getByRole("checkbox", {
      name: "일반 작업 완료 상태",
    }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        "작업을 완료했습니다.",
        expect.objectContaining({
          duration: 8_000,
          action: expect.objectContaining({
            label: "되돌리기",
            onClick: expect.any(Function),
          }),
        }),
      );
    });

    const completionOptions = toast.success.mock.calls.at(-1)?.[1] as {
      action: { onClick: () => void };
    };
    completionOptions.action.onClick();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/v1/tasks/manual-task",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "active" }),
        }),
      );
      expect(toast.success)
        .toHaveBeenLastCalledWith("작업을 진행 상태로 되돌렸습니다.");
    });
  });

  it("shows carried state and completes an inline routine item", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ task: {} }));
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TodayPlanner, {
      tasks: [routine],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    expect(screen.getByText("2일 이월")).toBeInTheDocument();
    expect(screen.getByText("루틴", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "내일" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", {
      name: "턱걸이 + 딥스 루틴 완료 상태",
    }));

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/tasks/routine-child", expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ status: "done" }),
    }));
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith("루틴 항목을 완료했습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
    const completedHistory = document.querySelector("[data-today-completed]");
    expect(completedHistory).not.toBeNull();
    expect(within(completedHistory as HTMLElement).getByText("운동 루틴"))
      .toBeInTheDocument();
    expect(within(completedHistory as HTMLElement).getByText("반복 회차"))
      .toBeInTheDocument();
  });

  it("shows and reopens completed tasks supplied by the Today server query", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ task: {} }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TodayPlanner, {
      tasks: [],
      completedTasks: [{
        ...routine,
        status: "done",
        completedAt: "2026-07-22T03:30:00.000Z",
      }],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    expect(screen.getByText("오늘의 열린 작업을 모두 마쳤습니다."))
      .toBeInTheDocument();
    const completedHistory = document.querySelector("[data-today-completed]");
    expect(completedHistory).not.toBeNull();
    expect(within(completedHistory as HTMLElement).getByText("오늘 완료"))
      .toBeInTheDocument();
    expect(within(completedHistory as HTMLElement).getByText("운동 루틴"))
      .toBeInTheDocument();

    fireEvent.click(
      within(completedHistory as HTMLElement).getByLabelText(
        "운동 루틴 완료 취소",
      ),
    );

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/tasks/routine-root",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ status: "active" }),
      }),
    );
    await waitFor(() => {
      expect(document.querySelector("[data-today-completed]")).toBeNull();
      expect(toast.success)
        .toHaveBeenCalledWith("작업을 진행 상태로 되돌렸습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
  });
});
