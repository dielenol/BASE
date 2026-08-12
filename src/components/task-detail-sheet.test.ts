/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { TaskDetailSheet } from "@/components/task-detail-sheet";
import type { TaskDetail, TaskSummary } from "@/modules/tasks/types";

const { refresh, toastError, toastSuccess } = vi.hoisted(() => ({
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

vi.mock("@/actions/task-series", () => ({
  createTaskSeriesAction: vi.fn(),
  updateTaskSeriesAction: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    error: toastError,
    success: toastSuccess,
  },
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
  recurrenceSchedule: "격주 월·수",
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

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("TaskDetailSheet", () => {
  it("preloads editor data while closed and reuses it on first open", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload());
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const rendered = render(createElement(TaskDetailSheet, {
      task,
      open: false,
      preload: true,
    }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    expect(screen.queryByLabelText("제목")).not.toBeInTheDocument();

    rendered.rerender(createElement(TaskDetailSheet, {
      task,
      open: true,
      preload: true,
    }));

    expect(await screen.findByDisplayValue(task.title)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    ["macOS", { metaKey: true }],
    ["Windows and Linux", { ctrlKey: true }],
  ])("saves with the %s keyboard shortcut", async (_platform, modifier) => {
    const fetchMock = vi.fn(async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${task.id}` && init?.method === "PATCH") {
        return Response.json({ task: detail });
      }
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload());
      }
      if (url === `/api/v1/tasks/${task.id}`) {
        return Response.json({ task: detail, timeZone: "Asia/Seoul" });
      }
      if (url === "/api/v1/projects") return Response.json({ projects: [] });
      if (url === "/api/v1/areas") return Response.json({ areas: [] });
      if (url === "/api/v1/tags") return Response.json({ tags: [] });
      if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [task] });
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TaskDetailSheet, { task, open: true }));

    const title = await screen.findByLabelText("제목");
    fireEvent.change(title, { target: { value: "단축키로 저장한 작업" } });
    fireEvent.keyDown(title, {
      key: "Enter",
      isComposing: true,
      ...modifier,
    });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"))
      .toBe(false);
    fireEvent.keyDown(title, { key: "Enter", ...modifier });

    await waitFor(() => {
      const saveCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
      expect(saveCall).toBeDefined();
      expect(JSON.parse(String(saveCall?.[1]?.body))).toMatchObject({
        title: "단축키로 저장한 작업",
      });
    });
    expect(screen.getByTitle("⌘ Enter 또는 Ctrl Enter로 저장"))
      .toHaveAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");
  });

  it("adds a subtask with Enter without submitting the task form", async () => {
    const createdChild = {
      ...task,
      id: "subtask-1",
      title: "Enter로 만든 하위 작업",
      parentTaskId: task.id,
      seriesId: detail.seriesId,
      seriesOccurrenceAt: detail.seriesOccurrenceAt,
      children: [],
    };
    const onSubtasksChange = vi.fn();
    const fetchMock = vi.fn(async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      if (url === "/api/v1/tasks" && init?.method === "POST") {
        return Response.json({ task: createdChild });
      }
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload());
      }
      if (url === `/api/v1/tasks/${task.id}`) {
        return Response.json({ task: detail, timeZone: "Asia/Seoul" });
      }
      if (url === "/api/v1/projects") return Response.json({ projects: [] });
      if (url === "/api/v1/areas") return Response.json({ areas: [] });
      if (url === "/api/v1/tags") return Response.json({ tags: [] });
      if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [task] });
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TaskDetailSheet, {
      task,
      open: true,
      onSubtasksChange,
    }));

    const input = await screen.findByLabelText("추가할 하위 작업 제목");
    input.focus();
    fireEvent.change(input, { target: { value: "  Enter로 만든 하위 작업  " } });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST"))
      .toBe(false);

    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      const createCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
      expect(createCall).toBeDefined();
      expect(JSON.parse(String(createCall?.[1]?.body))).toMatchObject({
        title: "Enter로 만든 하위 작업",
        parentTaskId: task.id,
      });
      expect(input).toHaveValue("");
      expect(onSubtasksChange).toHaveBeenCalledWith(detail.children);
    });
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"))
      .toBe(false);
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("aria-keyshortcuts", "Enter");
    expect(screen.getByTitle("Enter로 하위 작업 추가"))
      .toHaveAccessibleName("하위 작업 추가");
  });

  it("reuses editor options while navigating between tasks in one sheet session", async () => {
    const nextTask: TaskSummary = {
      ...task,
      id: "task-2",
      title: "다음 작업",
      seriesId: null,
      seriesOccurrenceAt: null,
    };
    const nextDetail: TaskDetail = {
      ...detail,
      ...nextTask,
      tags: [],
      children: [],
      parent: null,
      series: null,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload(detail, [task, nextTask]));
      }
      if (url === `/api/v1/tasks/${nextTask.id}`) {
        return Response.json({ task: nextDetail, timeZone: "Asia/Seoul" });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const rendered = render(createElement(TaskDetailSheet, { task, open: true }));

    expect(await screen.findByDisplayValue(task.title)).toBeInTheDocument();
    rendered.rerender(createElement(TaskDetailSheet, { task: nextTask, open: true }));

    expect(await screen.findByDisplayValue(nextTask.title)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      `/api/v1/tasks/${task.id}/editor`,
      `/api/v1/tasks/${nextTask.id}`,
    ]);
  });

  it("edits a subtask title inline", async () => {
    const child = {
      ...task,
      id: "subtask-1",
      title: "수정 전 하위 작업",
      parentTaskId: task.id,
      children: [],
    };
    let currentDetail = { ...detail, children: [child] };
    const onSubtasksChange = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${child.id}` && init?.method === "PATCH") {
        child.title = String(JSON.parse(String(init.body)).title);
        currentDetail = { ...currentDetail, children: [{ ...child }] };
        return Response.json({ task: child });
      }
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload(currentDetail, [task, child]));
      }
      if (url === `/api/v1/tasks/${task.id}`) return Response.json({ task: currentDetail, timeZone: "Asia/Seoul" });
      if (url === "/api/v1/projects") return Response.json({ projects: [] });
      if (url === "/api/v1/areas") return Response.json({ areas: [] });
      if (url === "/api/v1/tags") return Response.json({ tags: [] });
      if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [task, child] });
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskDetailSheet, { task, open: true, onSubtasksChange }));

    fireEvent.click(await screen.findByRole("button", { name: "수정 전 하위 작업 수정" }));
    const titleInput = screen.getByLabelText("수정 전 하위 작업 수정할 제목");
    fireEvent.change(titleInput, { target: { value: "수정된 하위 작업" } });
    fireEvent.keyDown(titleInput, { key: "Enter" });

    await waitFor(() => expect(screen.getByText("수정된 하위 작업")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/tasks/${child.id}`, expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ title: "수정된 하위 작업" }),
    }));
    expect(onSubtasksChange).toHaveBeenCalledWith(currentDetail.children);
    expect(toastSuccess).toHaveBeenCalledWith("하위 작업을 수정했습니다.");
  });

  it("moves a subtask to the trash", async () => {
    const child = {
      ...task,
      id: "subtask-1",
      title: "제거할 하위 작업",
      parentTaskId: task.id,
      children: [],
    };
    let currentDetail = { ...detail, children: [child] };
    const onSubtasksChange = vi.fn();
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${child.id}` && init?.method === "DELETE") {
        currentDetail = { ...currentDetail, children: [] };
        return Response.json({ task: child });
      }
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload(currentDetail, [task, child]));
      }
      if (url === `/api/v1/tasks/${task.id}`) return Response.json({ task: currentDetail, timeZone: "Asia/Seoul" });
      if (url === "/api/v1/projects") return Response.json({ projects: [] });
      if (url === "/api/v1/areas") return Response.json({ areas: [] });
      if (url === "/api/v1/tags") return Response.json({ tags: [] });
      if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [task, child] });
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskDetailSheet, { task, open: true, onSubtasksChange }));

    fireEvent.click(await screen.findByRole("button", { name: "제거할 하위 작업 제거" }));

    await waitFor(() => expect(screen.queryByText("제거할 하위 작업")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/tasks/${child.id}`, { method: "DELETE" });
    expect(onSubtasksChange).toHaveBeenCalledWith([]);
    expect(toastSuccess).toHaveBeenCalledWith("하위 작업을 휴지통으로 이동했습니다.");
  });

  it.each([
    [
      "shows the parent-task validation reason and next action",
      () => Response.json({
        error: "INVALID_PARENT_TASK",
        message: "현재 작업의 하위 작업은 상위 작업으로 지정할 수 없습니다. 다른 작업을 선택해주세요.",
      }, { status: 400 }),
      "현재 작업의 하위 작업은 상위 작업으로 지정할 수 없습니다. 다른 작업을 선택해주세요.",
    ],
    [
      "explains which invalid field needs to be selected again",
      () => Response.json({
        error: "INVALID_INPUT",
        issues: [{
          code: "invalid_format",
          path: ["parentTaskId"],
          message: "Invalid UUID",
        }],
      }, { status: 400 }),
      "상위 작업을 목록에서 다시 선택해주세요.",
    ],
    [
      "identifies an internal server failure without exposing private details",
      () => Response.json({ error: "INTERNAL_ERROR" }, { status: 500 }),
      "서버에서 저장을 처리하는 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.",
    ],
  ])("%s in the save toast", async (_name, patchResponse, description) => {
    stubTaskDetailRequests(patchResponse);
    render(createElement(TaskDetailSheet, { task, open: true }));

    const saveButton = await screen.findByTitle("⌘ Enter 또는 Ctrl Enter로 저장");
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(toastError).toHaveBeenCalledWith("작업을 저장하지 못했습니다.", {
        description,
      });
    });
  });

  it("shows recurrence status, readable schedule, interval, and selected weekdays", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === `/api/v1/tasks/${task.id}/editor`) {
        return Response.json(taskEditorPayload());
      }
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
      if (url === `/api/v1/tasks/${singleTask.id}/editor`) {
        return Response.json(taskEditorPayload(singleDetail, [singleTask]));
      }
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

function stubTaskDetailRequests(patchResponse: () => Response) {
  vi.stubGlobal("fetch", vi.fn(async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const url = String(input);
    if (url === `/api/v1/tasks/${task.id}` && init?.method === "PATCH") {
      return patchResponse();
    }
    if (url === `/api/v1/tasks/${task.id}/editor`) {
      return Response.json(taskEditorPayload());
    }
    if (url === `/api/v1/tasks/${task.id}`) {
      return Response.json({ task: detail, timeZone: "Asia/Seoul" });
    }
    if (url === "/api/v1/projects") return Response.json({ projects: [] });
    if (url === "/api/v1/areas") return Response.json({ areas: [] });
    if (url === "/api/v1/tags") return Response.json({ tags: [] });
    if (url.startsWith("/api/v1/tasks?")) return Response.json({ tasks: [task] });
    return new Response(null, { status: 404 });
  }));
}

function taskEditorPayload(
  taskDetail: TaskDetail = detail,
  parentCandidates: TaskSummary[] = [task],
) {
  return {
    task: taskDetail,
    timeZone: "Asia/Seoul",
    options: {
      projects: [],
      areas: [],
      tags: [],
      parentCandidates,
    },
  };
}
