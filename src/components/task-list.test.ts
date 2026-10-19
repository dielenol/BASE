/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { TaskList } from "@/components/task-list";
import { TaskHierarchyActionProvider } from "@/components/task-hierarchy-action-provider";
import {
  HIERARCHY_CONFIRMATION_ERROR_CODE,
  HIERARCHY_CONFIRMATION_KIND,
} from "@/modules/tasks/hierarchy";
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
  recurrenceSchedule: null,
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
  vi.useRealTimers();
});

describe("TaskList row actions", () => {
  it("reflects refreshed task statuses while preserving a confirmed local update until refresh", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    const rendered = render(createElement(TaskList, { tasks: [task] }));

    fireEvent.click(screen.getByRole("button", { name: `${task.title} 완료 처리` }));
    await screen.findByRole("button", { name: `${task.title} 완료 취소` });
    rendered.rerender(createElement(TaskList, { tasks: [{ ...task, notes: "목록 새로고침 대기" }] }));
    expect(screen.getByRole("button", { name: `${task.title} 완료 취소` })).toBeInTheDocument();

    rendered.rerender(createElement(TaskList, { tasks: [{ ...task, status: "done" }] }));
    expect(screen.getByRole("button", { name: `${task.title} 완료 취소` })).toBeInTheDocument();
    const completionOptions = toast.success.mock.calls[0]?.[1] as {
      action: { onClick: () => Promise<void> };
    };
    await act(async () => completionOptions.action.onClick());
    expect(screen.getByRole("button", { name: `${task.title} 완료 처리` })).toBeInTheDocument();

    rendered.rerender(createElement(TaskList, { tasks: [{ ...task, status: "active" }] }));
    expect(screen.getByRole("button", { name: `${task.title} 완료 처리` })).toBeInTheDocument();

    rendered.rerender(createElement(TaskList, { tasks: [{ ...task, status: "done" }] }));
    expect(screen.getByRole("button", { name: `${task.title} 완료 취소` })).toBeInTheDocument();
  });

  it("preserves newer server status when an older completion request fails", async () => {
    let rejectRequest!: (error: Error) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((_resolve, reject) => {
      rejectRequest = reject;
    })));
    const rendered = render(createElement(TaskList, { tasks: [task] }));
    fireEvent.click(screen.getByRole("button", { name: `${task.title} 완료 처리` }));

    rendered.rerender(createElement(TaskList, { tasks: [{ ...task, status: "done" }] }));
    await act(async () => rejectRequest(new TypeError("Failed to fetch")));

    expect(screen.getByRole("button", { name: `${task.title} 완료 취소` })).toBeEnabled();
    expect(toast.error).toHaveBeenCalledWith("네트워크 연결을 확인한 뒤 다시 시도해주세요.");
  });

  it.each(["removed", "trashed"])("excludes %s tasks from the selection count and bulk payload", async (change) => {
    const otherTask = { ...task, id: "task-2", title: "계속 선택된 작업" };
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ deletedCount: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    const rendered = render(createElement(TaskList, { tasks: [task, otherTask], selectable: true }));
    fireEvent.click(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" }));
    expect(screen.getByText("일괄 작업 전체 선택 · 2개 선택")).toBeInTheDocument();

    rendered.rerender(createElement(TaskList, {
      tasks: change === "removed" ? [otherTask] : [{ ...task, deletedAt: "2026-09-07T00:00:00.000Z" }, otherTask],
      selectable: true,
    }));
    expect(screen.getByText("일괄 작업 전체 선택 · 1개 선택")).toBeInTheDocument();

    rendered.rerender(createElement(TaskList, { tasks: [task, otherTask], selectable: true }));
    expect(screen.getByRole("checkbox", { name: `${task.title} 일괄 작업 선택` })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: `${otherTask.title} 일괄 작업 선택` })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "선택한 1개 작업을 휴지통으로 이동" }));

    expect(fetchMock).toHaveBeenCalledWith("/api/v1/tasks/bulk", expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ ids: [otherTask.id] }),
    }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });

  it("clears bulk selection when inherited completion disables editing", () => {
    const rendered = render(createElement(TaskList, { tasks: [task], selectable: true }));
    fireEvent.click(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" }));
    rendered.rerender(createElement(TaskList, { tasks: [task], selectable: true, completionInherited: true }));
    expect(screen.queryByRole("checkbox", { name: "일괄 작업 전체 선택" })).not.toBeInTheDocument();

    rendered.rerender(createElement(TaskList, { tasks: [task], selectable: true }));
    expect(screen.getByText("일괄 작업 전체 선택 · 0개 선택")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: `${task.title} 일괄 작업 선택` })).not.toBeChecked();
  });

  it("opens task details from the text area with pointer and keyboard affordances", () => {
    render(createElement(TaskList, { tasks: [task], preloadDetails: true }));

    const contentTrigger = screen.getByRole("button", {
      name: `${task.title} 상세 화면 열기`,
    });
    expect(contentTrigger).toHaveClass("cursor-pointer");
    expect(contentTrigger).toHaveAttribute("tabindex", "0");
    expect(taskDetailSheet).not.toHaveBeenCalled();

    fireEvent.focus(contentTrigger);
    expect(taskDetailSheet.mock.calls.at(-1)?.[0]).toEqual(expect.objectContaining({
      open: false,
      preload: true,
      task,
    }));

    fireEvent.click(screen.getByText(task.title));

    const detailProps = taskDetailSheet.mock.calls.at(-1)?.[0] as {
      open: boolean;
      task: TaskSummary;
    };
    expect(detailProps).toEqual(expect.objectContaining({ open: true, task }));
    expect(screen.getByRole("button", { name: `${task.title} 상세 열기` }))
      .toHaveClass("cursor-pointer");
  });

  it("renders markdown notes as formatted task-list previews", () => {
    render(createElement(TaskList, {
      tasks: [{
        ...task,
        notes: "## 목표\n**중요한** 내용\n\n- 첫째\n- 둘째",
      }],
    }));

    const note = screen.getByRole("note", { name: `${task.title} 메모` });
    expect(note).toHaveTextContent("목표");
    expect(within(note).getByText("중요한", { selector: "strong" })).toBeInTheDocument();
    expect(within(note).getByRole("list")).toHaveTextContent("첫째둘째");
    expect(note).not.toHaveTextContent("##");
    expect(note).not.toHaveTextContent("**");

    const detailRenderCount = taskDetailSheet.mock.calls.length;
    const expandButton = screen.getByRole("button", { name: `${task.title} 메모 자세히 보기` });
    expect(expandButton).toHaveAttribute("data-size", "content");
    expect(expandButton).not.toHaveClass("sm:h-6");
    expect(note).toHaveClass("max-h-[3.75rem]");
    fireEvent.click(expandButton);

    expect(note).not.toHaveClass("max-h-[3.75rem]");
    expect(screen.getByRole("button", { name: `${task.title} 메모 접기` })).toHaveAttribute("aria-expanded", "true");
    expect(taskDetailSheet).toHaveBeenCalledTimes(detailRenderCount);
  });

  it("keeps bulk selection separate and completes a task from the right action", async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () => new Response("{}", { status: 200 }),
    );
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
      expect(refresh).toHaveBeenCalledOnce();
    });

    const completionOptions = toast.success.mock.calls.at(-1)?.[1] as {
      action: { onClick: () => void };
    };
    completionOptions.action.onClick();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenLastCalledWith(
        `/api/v1/tasks/${task.id}`,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "active" }),
        }),
      );
      expect(toast.success)
        .toHaveBeenLastCalledWith("작업을 진행 상태로 되돌렸습니다.");
      expect(refresh).toHaveBeenCalledTimes(2);
    });
  });

  it("shows project-inherited completion without changing the task", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const somedayTask = { ...task, status: "someday" as const };
    render(createElement(TaskList, {
      tasks: [somedayTask],
      selectable: true,
      groupBy: "status",
      completionInherited: true,
    }));

    expect(document.querySelector('[data-task-group="완료"]')).toBeInTheDocument();
    expect(screen.getByText(task.title)).toHaveClass("line-through");
    expect(screen.getByText("프로젝트 완료로 표시"))
      .toHaveAttribute("title", "실제 상태는 언젠가로 보존됩니다.");
    expect(screen.queryByRole("checkbox", { name: `${task.title} 일괄 작업 선택` }))
      .not.toBeInTheDocument();

    const completionButton = screen.getByRole("button", {
      name: `${task.title} 프로젝트 완료로 완료 표시됨`,
    });
    expect(completionButton).toBeDisabled();
    fireEvent.click(completionButton);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("places the completed status group after open status groups", () => {
    const completed = {
      ...task,
      id: "completed-task",
      title: "완료한 작업",
      status: "done" as const,
      completedAt: "2026-07-22T01:00:00.000Z",
    };
    const active = {
      ...task,
      id: "active-task",
      title: "진행 중인 작업",
    };

    render(createElement(TaskList, {
      tasks: [completed, active],
      groupBy: "status",
    }));

    expect(
      [...document.querySelectorAll("[data-task-group]")]
        .map((element) => element.getAttribute("data-task-group")),
    ).toEqual(["진행", "완료"]);
  });

  it("toggles status categories independently and starts only completion collapsed", () => {
    const completed = {
      ...task,
      id: "completed-task",
      title: "완료한 작업",
      status: "done" as const,
      completedAt: "2026-07-22T01:00:00.000Z",
    };
    const active = {
      ...task,
      id: "active-task",
      title: "진행 중인 작업",
    };

    render(createElement(TaskList, {
      tasks: [completed, active],
      groupBy: "status",
      collapsibleGroups: true,
      defaultCollapsedGroups: ["완료"],
    }));

    const activeToggle = screen.getByRole("button", { name: "진행 카테고리 접기" });
    const completedToggle = screen.getByRole("button", { name: "완료 카테고리 펼치기" });
    expect(activeToggle).toHaveAttribute("aria-expanded", "true");
    expect(completedToggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(active.title)).toBeVisible();
    expect(screen.getByText(completed.title)).not.toBeVisible();

    fireEvent.click(activeToggle);
    expect(screen.getByRole("button", { name: "진행 카테고리 펼치기" }))
      .toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(active.title)).not.toBeVisible();

    fireEvent.click(completedToggle);
    expect(screen.getByRole("button", { name: "완료 카테고리 접기" }))
      .toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(completed.title)).toBeVisible();
  });

  it("moves selected tasks to the trash from the bulk toolbar", async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () => Response.json({ deletedIds: [task.id], deletedCount: 1 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskList, { tasks: [task], selectable: true }));

    fireEvent.click(screen.getByRole("checkbox", {
      name: `${task.title} 일괄 작업 선택`,
    }));
    fireEvent.click(screen.getByRole("button", {
      name: "선택한 1개 작업을 휴지통으로 이동",
    }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/tasks/bulk",
      expect.objectContaining({
        method: "DELETE",
        body: JSON.stringify({ ids: [task.id] }),
      }),
    );
    await waitFor(() => {
      expect(toast.success)
        .toHaveBeenCalledWith("1개 작업을 휴지통으로 이동했습니다.");
      expect(screen.queryByRole("button", {
        name: "선택한 1개 작업을 휴지통으로 이동",
      })).not.toBeInTheDocument();
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it.each([true, false])("confirms recurring bulk trash scope with stopRecurring=%s", async (stopRecurring) => {
    const recurringTask = { ...task, seriesId: "series-1" };
    const fetchMock = vi.fn().mockImplementation(async () => Response.json({ deletedCount: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskList, { tasks: [recurringTask], selectable: true }));
    fireEvent.click(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" }));
    const trash = screen.getByRole("button", { name: "선택한 1개 작업을 휴지통으로 이동" });
    fireEvent.click(trash);
    expect(screen.getByRole("alertdialog")).toHaveTextContent("같은 제목의 다음 반복 작업이 목록에 다시 나타납니다.");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" })).toBeChecked();

    fireEvent.click(trash);
    expect(screen.getByRole("radio", { name: "반복도 중지하고 삭제" })).toBeChecked();
    if (!stopRecurring) fireEvent.click(screen.getByRole("radio", { name: "이번 회차만 삭제" }));
    fireEvent.click(screen.getByRole("button", {
      name: stopRecurring ? "반복 중지하고 이동" : "이번 회차만 이동",
    }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/tasks/bulk", expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ ids: [task.id], ...(stopRecurring ? { stopRecurring: true } : {}) }),
    }));
    expect(toast.success).toHaveBeenCalledWith(stopRecurring
      ? "1개 작업을 휴지통으로 이동하고 반복을 중지했습니다."
      : "1개 작업을 휴지통으로 이동했습니다.");
  });

  it("preserves the recurrence choice through descendant confirmation and keeps selection after failure", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        error: HIERARCHY_CONFIRMATION_ERROR_CODE,
        details: { kind: HIERARCHY_CONFIRMATION_KIND, action: "trash", subjectTitle: task.title, descendantCount: 1 },
      }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({}, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskHierarchyActionProvider, null,
      createElement(TaskList, { tasks: [{ ...task, seriesId: "series-1" }], selectable: true }),
    ));
    fireEvent.click(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" }));
    fireEvent.click(screen.getByRole("button", { name: "선택한 1개 작업을 휴지통으로 이동" }));
    fireEvent.click(screen.getByRole("button", { name: "반복 중지하고 이동" }));
    fireEvent.click(await screen.findByRole("button", { name: "모두 휴지통으로" }));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("작업을 휴지통으로 이동하지 못했습니다.");
      expect(screen.getByRole("button", { name: "선택한 1개 작업을 휴지통으로 이동" })).toBeEnabled();
    });
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/tasks/bulk", expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ ids: [task.id], stopRecurring: true, cascade: true }),
    }));
    expect(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" })).toBeChecked();
    expect(refresh).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("does not offer to stop a series when only its subtask is selected", async () => {
    const child = { ...task, seriesId: "series-1", parentTaskId: "parent-1" };
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ deletedCount: 1 }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TaskList, { tasks: [child], selectable: true }));
    fireEvent.click(screen.getByRole("checkbox", { name: "일괄 작업 전체 선택" }));
    fireEvent.click(screen.getByRole("button", { name: "선택한 1개 작업을 휴지통으로 이동" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/tasks/bulk", expect.objectContaining({
      body: JSON.stringify({ ids: [task.id] }),
    }));
  });

  it("asks before cascading an action to descendants and retries only after approval", async () => {
    const confirmationResponse = () => Response.json({
      error: HIERARCHY_CONFIRMATION_ERROR_CODE,
      message: "하위 작업에 함께 적용되는 변경입니다. 영향 범위를 확인해주세요.",
      details: {
        kind: HIERARCHY_CONFIRMATION_KIND,
        action: "trash",
        subjectTitle: task.title,
        descendantCount: 2,
      },
    }, { status: 409 });
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => confirmationResponse())
      .mockImplementationOnce(async () => confirmationResponse())
      .mockResolvedValueOnce(Response.json({ task: { id: task.id } }));
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TaskHierarchyActionProvider, null,
      createElement(TaskList, { tasks: [task] }),
    ));

    fireEvent.click(screen.getByRole("button", {
      name: `${task.title} 휴지통으로 이동`,
    }));

    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "하위 작업 2개도 함께 휴지통으로 옮길까요?",
    );
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(refresh).not.toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", {
      name: `${task.title} 휴지통으로 이동`,
    }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "하위 작업 2개도 함께 휴지통으로 옮길까요?",
    );
    fireEvent.click(screen.getByRole("button", { name: "모두 휴지통으로" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(fetchMock).toHaveBeenLastCalledWith(
        `/api/v1/tasks/${task.id}?cascade=true`,
        { method: "DELETE" },
      );
      expect(toast.success).toHaveBeenCalledWith("휴지통으로 이동했습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("reopens only the selected task when the hierarchy dialog chooses the self-only action", async () => {
    const completed = {
      ...task,
      status: "done" as const,
      completedAt: "2026-07-22T01:00:00.000Z",
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        error: HIERARCHY_CONFIRMATION_ERROR_CODE,
        message: "하위 작업에 함께 적용되는 변경입니다. 영향 범위를 확인해주세요.",
        details: {
          kind: HIERARCHY_CONFIRMATION_KIND,
          action: "status",
          subjectTitle: completed.title,
          descendantCount: 2,
          nextStatus: "active",
          allowSelfOnly: true,
        },
      }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ task: { id: completed.id } }));
    vi.stubGlobal("fetch", fetchMock);

    render(createElement(TaskHierarchyActionProvider, null,
      createElement(TaskList, { tasks: [completed] }),
    ));

    fireEvent.click(screen.getByRole("button", {
      name: `${completed.title} 완료 취소`,
    }));

    const confirmation = await screen.findByRole("alertdialog");
    expect(confirmation).toHaveTextContent("하위 작업 2개도 다시 열기할까요?");
    fireEvent.click(within(confirmation).getByRole("button", {
      name: "이 작업만 다시 열기",
    }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenLastCalledWith(
        `/api/v1/tasks/${completed.id}`,
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "active", cascade: false }),
        }),
      );
      expect(toast.success)
        .toHaveBeenCalledWith("작업을 진행 상태로 되돌렸습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("selects and clears descendants with their parent without selecting ancestors", () => {
    const child = {
      ...task,
      id: "task-child",
      title: "하위 작업",
      parentTaskId: task.id,
      position: 1,
    };
    const grandchild = {
      ...task,
      id: "task-grandchild",
      title: "손자 작업",
      parentTaskId: child.id,
      position: 2,
    };
    render(createElement(TaskList, {
      tasks: [task, child, grandchild],
      selectable: true,
    }));

    const parentCheckbox = screen.getByRole("checkbox", {
      name: `${task.title} 일괄 작업 선택`,
    });
    const childCheckbox = screen.getByRole("checkbox", {
      name: `${child.title} 일괄 작업 선택`,
    });
    const grandchildCheckbox = screen.getByRole("checkbox", {
      name: `${grandchild.title} 일괄 작업 선택`,
    });

    fireEvent.click(parentCheckbox);

    expect(parentCheckbox).toBeChecked();
    expect(childCheckbox).toBeChecked();
    expect(grandchildCheckbox).toBeChecked();
    expect(screen.getByText("일괄 작업 전체 선택 · 3개 선택")).toBeInTheDocument();

    fireEvent.click(parentCheckbox);

    expect(parentCheckbox).not.toBeChecked();
    expect(childCheckbox).not.toBeChecked();
    expect(grandchildCheckbox).not.toBeChecked();

    fireEvent.click(childCheckbox);

    expect(parentCheckbox).not.toBeChecked();
    expect(childCheckbox).toBeChecked();
    expect(grandchildCheckbox).toBeChecked();
    expect(screen.getByText("일괄 작업 전체 선택 · 2개 선택")).toBeInTheDocument();
  });

  it("keeps compact task hierarchy depth and marks descendants as subtasks", () => {
    const child = {
      ...task,
      id: "task-child",
      title: "하위 작업",
      parentTaskId: task.id,
      position: 1,
    };
    const grandchild = {
      ...task,
      id: "task-grandchild",
      title: "손자 작업",
      parentTaskId: child.id,
      position: 2,
    };
    render(createElement(TaskList, {
      tasks: [grandchild, task, child],
      compact: true,
      hierarchyContext: {
        [task.id]: { parentTitle: null, completionDescendantCount: 2 },
        [child.id]: { parentTitle: task.title, completionDescendantCount: 1 },
        [grandchild.id]: { parentTitle: child.title, completionDescendantCount: 0 },
      },
    }));

    const parentRow = screen.getByRole("button", {
      name: `${task.title} 상세 화면 열기`,
    }).closest("[data-task-depth]");
    const childRow = screen.getByRole("button", {
      name: `${child.title} 상세 화면 열기`,
    }).closest("[data-task-depth]");
    const grandchildRow = screen.getByRole("button", {
      name: `${grandchild.title} 상세 화면 열기`,
    }).closest("[data-task-depth]");

    expect(parentRow).toHaveAttribute("data-task-depth", "0");
    expect(childRow).toHaveAttribute("data-task-depth", "1");
    expect(grandchildRow).toHaveAttribute("data-task-depth", "2");
    expect(parentRow?.querySelector('[data-task-relationship="subtask"]'))
      .not.toBeInTheDocument();
    expect(childRow?.querySelector('[data-task-relationship="subtask"]'))
      .toHaveTextContent("하위 작업");
    expect(grandchildRow?.querySelector('[data-task-relationship="subtask"]'))
      .toHaveTextContent("하위 작업");
    expect(parentRow?.querySelector('[data-task-completion-descendant-count="2"]'))
      .toHaveTextContent("함께 완료할 하위 작업 2개");
    expect(childRow?.querySelector('[data-task-completion-descendant-count="1"]'))
      .toHaveTextContent("함께 완료할 하위 작업 1개");
    expect(childRow).toHaveTextContent(`상위: ${task.title}`);
    expect(grandchildRow).toHaveTextContent(`상위: ${child.title}`);
  });

  it("visually indents a compact subtask when its parent is outside the list", () => {
    const child = {
      ...task,
      id: "task-with-hidden-parent",
      title: "부모가 목록 밖인 하위 작업",
      parentTaskId: "hidden-parent",
    };
    render(createElement(TaskList, {
      tasks: [child],
      compact: true,
      hierarchyContext: {
        [child.id]: {
          parentTitle: "목록 밖 상위 작업",
          completionDescendantCount: 0,
        },
      },
    }));

    const row = screen.getByRole("button", {
      name: `${child.title} 상세 화면 열기`,
    }).closest("[data-task-depth]");
    expect(row).toHaveAttribute("data-task-depth", "0");
    expect(row).toHaveAttribute("data-task-visual-depth", "1");
    expect(row).toHaveStyle({ paddingLeft: "1.25rem" });
    expect(row?.querySelector('[data-task-relationship="subtask"]'))
      .toHaveTextContent("하위 작업");
    expect(row).toHaveTextContent("상위: 목록 밖 상위 작업");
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
      expect(toast.success).toHaveBeenCalledWith(
        "작업을 완료했습니다.",
        expect.objectContaining({
          action: expect.objectContaining({ label: "되돌리기" }),
        }),
      );
      expect(refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps completed tasks last by default while honoring an explicit sort", () => {
    const completed = {
      ...task,
      id: "completed-task",
      title: "가나다 완료 작업",
      status: "done" as const,
      priority: 3,
      plannedOn: "2026-07-20",
      completedAt: "2026-07-28T01:00:00.000Z",
    };
    const open = {
      ...task,
      id: "open-task",
      title: "하하하 진행 작업",
      priority: 0,
      plannedOn: "2026-07-28",
    };
    const { rerender } = render(createElement(TaskList, {
      tasks: [completed, open],
    }));

    expect(
      screen.getAllByRole("button", { name: /상세 화면 열기/ })
        .map((element) => element.getAttribute("aria-label")),
    ).toEqual([
      `${open.title} 상세 화면 열기`,
      `${completed.title} 상세 화면 열기`,
    ]);

    rerender(createElement(TaskList, {
      tasks: [completed, open],
      sortBy: "title",
    }));

    expect(
      screen.getAllByRole("button", { name: /상세 화면 열기/ })
        .map((element) => element.getAttribute("aria-label")),
    ).toEqual([
      `${completed.title} 상세 화면 열기`,
      `${open.title} 상세 화면 열기`,
    ]);
  });

  it("groups completed history into today, yesterday, and dated sections", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-28T03:00:00.000Z"));
    const completedTasks = [
      {
        ...task,
        id: "completed-today",
        title: "오늘 완료",
        status: "done" as const,
        completedAt: "2026-07-28T01:00:00.000Z",
      },
      {
        ...task,
        id: "completed-yesterday",
        title: "어제 완료",
        status: "done" as const,
        completedAt: "2026-07-27T01:00:00.000Z",
      },
      {
        ...task,
        id: "completed-older",
        title: "이전 완료",
        status: "done" as const,
        completedAt: "2026-07-25T01:00:00.000Z",
      },
    ];

    render(createElement(TaskList, {
      tasks: completedTasks,
      groupBy: "completed",
      sortBy: "completed",
      timeZone: "Asia/Seoul",
    }));

    const groupLabels = [...document.querySelectorAll("[data-task-group]")]
      .map((element) => element.getAttribute("data-task-group"));
    expect(groupLabels.slice(0, 2)).toEqual(["오늘", "어제"]);
    expect(groupLabels[2]).toContain("2026년 7월 25일");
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
      tasks: [{
        ...task,
        seriesId: "series-1",
        recurrenceSchedule: "격주 월·수",
        carryoverDays: 2,
      }],
    }));

    expect(screen.getByLabelText("반복 일정 격주 월·수"))
      .toHaveTextContent("격주 월·수");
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
