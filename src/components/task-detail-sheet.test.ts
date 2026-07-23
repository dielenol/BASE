/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { TaskDetailSheet } from "@/components/task-detail-sheet";
import type { TaskDetail, TaskSummary } from "@/modules/tasks/types";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/actions/task-series", () => ({
  createTaskSeriesAction: vi.fn(),
  updateTaskSeriesAction: vi.fn(),
}));

const task: TaskSummary = {
  id: "task-1",
  title: "격주 루틴",
  notes: null,
  status: "active",
  priority: 0,
  plannedOn: "2026-07-20",
  dueOn: null,
  durationMinutes: null,
  waitingFor: null,
  projectId: null,
  projectName: null,
  projectColor: null,
  areaId: null,
  areaName: null,
  parentTaskId: null,
  seriesId: "series-1",
  seriesOccurrenceAt: "2026-07-20T00:00:00.000Z",
  carryoverDays: 0,
  position: 0,
  completedAt: null,
  deletedAt: null,
  createdAt: "2026-07-20T00:00:00.000Z",
};

const detail: TaskDetail = {
  ...task,
  tags: [],
  children: [],
  parent: null,
  series: {
    id: "series-1",
    title: task.title,
    rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE",
    timeZone: "Asia/Seoul",
    startsAt: "2026-07-20T00:00:00.000Z",
    nextOccurrenceAt: "2026-08-03T00:00:00.000Z",
    taskTemplate: {},
    isActive: true,
  },
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("TaskDetailSheet recurrence editor", () => {
  it("shows recurrence status, readable schedule, interval, and selected weekdays", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${task.id}`) {
        return Response.json({ task: detail, timeZone: "Asia/Seoul" });
      }
      if (url === "/api/v1/projects") return Response.json({ projects: [] });
      if (url === "/api/v1/areas") return Response.json({ areas: [] });
      if (url === "/api/v1/tags") return Response.json({ tags: [] });
      if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [task] });
      return new Response(null, { status: 404 });
    }));

    render(createElement(TaskDetailSheet, { task, open: true }));

    await waitFor(() => {
      expect(screen.getByText("반복 중", { exact: true })).toBeInTheDocument();
    });
    expect(screen.getByText("격주 월·수", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "격주" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("반복 간격")).toHaveValue(2);
    expect(screen.getByRole("button", { name: "월" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "수" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "화" })).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps recurrence controls collapsed for a non-recurring task", async () => {
    const singleTask: TaskSummary = {
      ...task,
      id: "task-single",
      title: "한 번만 하는 작업",
      seriesId: null,
      seriesOccurrenceAt: null,
    };
    const singleDetail: TaskDetail = {
      ...detail,
      ...singleTask,
      series: null,
    };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${singleTask.id}`) {
        return Response.json({ task: singleDetail, timeZone: "Asia/Seoul" });
      }
      if (url === "/api/v1/projects") return Response.json({ projects: [] });
      if (url === "/api/v1/areas") return Response.json({ areas: [] });
      if (url === "/api/v1/tags") return Response.json({ tags: [] });
      if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [singleTask] });
      return new Response(null, { status: 404 });
    }));

    render(createElement(TaskDetailSheet, { task: singleTask, open: true }));

    await waitFor(() => {
      expect(screen.getByText("이 작업은 한 번만 수행하는 일반 작업입니다.", { exact: false }))
        .toBeInTheDocument();
    });
    expect(screen.getByRole("group", { name: "반복 모드" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "반복 안 함" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("빠른 설정")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("반복 간격")).not.toBeInTheDocument();
    expect(screen.queryByText("반복할 요일을 하나 이상 선택해주세요."))
      .not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "반복 설정" }));

    expect(screen.getByRole("button", { name: "반복 설정" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("빠른 설정")).toBeInTheDocument();
    expect(screen.getByLabelText("반복 간격")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "반복 시작" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "반복 안 함" }));

    expect(screen.getByRole("button", { name: "반복 안 함" }))
      .toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByLabelText("반복 간격")).not.toBeInTheDocument();
  });
});
