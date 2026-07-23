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
  TaskDetailSheet: () => null,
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
