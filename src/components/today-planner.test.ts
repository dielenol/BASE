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
    onDeleted,
    onSubtasksChange,
  }: {
    task: TodayTaskSummary;
    open?: boolean;
    onDeleted?: (taskId: string) => void;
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
    createElement("button", {
      type: "button",
      onClick: () => onDeleted?.(task.id),
    }, "현재 작업 삭제 시뮬레이션"),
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
  recurrenceSchedule: "격주 월·수",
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
    recurrenceSchedule: "격주 월·수",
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
  vi.restoreAllMocks();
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

  it("groups Today subtasks under their parent and exposes hidden hierarchy context", () => {
    const parent: TodayTaskSummary = {
      ...routine,
      id: "today-parent",
      title: "Today 상위 작업",
      parentTaskId: null,
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      position: 2,
      children: [],
    };
    const child: TodayTaskSummary = {
      ...parent,
      id: "today-child",
      title: "Today 하위 작업",
      parentTaskId: parent.id,
      position: 0,
    };
    const hiddenParentChild: TodayTaskSummary = {
      ...parent,
      id: "today-hidden-parent-child",
      title: "목록 밖 상위의 하위 작업",
      parentTaskId: "hidden-parent",
      position: 1,
    };

    render(createElement(TodayPlanner, {
      tasks: [child, hiddenParentChild, parent],
      completedTasks: [],
      hierarchyContext: {
        [parent.id]: { parentTitle: null, completionDescendantCount: 2 },
        [child.id]: { parentTitle: parent.title, completionDescendantCount: 1 },
        [hiddenParentChild.id]: {
          parentTitle: "목록 밖 상위 작업",
          completionDescendantCount: 0,
        },
      },
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    const parentRow = screen.getByRole("button", { name: `${parent.title} 상세 열기` })
      .closest("[data-today-task-depth]");
    const childRow = screen.getByRole("button", { name: `${child.title} 상세 열기` })
      .closest("[data-today-task-depth]");
    const hiddenParentChildRow = screen.getByRole("button", {
      name: `${hiddenParentChild.title} 상세 열기`,
    }).closest("[data-today-task-depth]");

    expect(parentRow).toHaveAttribute("data-today-task-depth", "0");
    expect(parentRow?.nextElementSibling).toBe(childRow);
    expect(within(parentRow as HTMLElement).getByRole("button", {
      name: `${parent.title} 순서 변경`,
    })).toBeInTheDocument();
    expect(parentRow?.querySelector('[data-today-task-completion-descendant-count="2"]'))
      .toHaveTextContent("함께 완료할 하위 작업 2개");
    expect(childRow).toHaveAttribute("data-today-task-depth", "1");
    expect(childRow).toHaveAttribute("data-today-task-visual-depth", "1");
    expect(childRow).toHaveStyle({ paddingLeft: "1.25rem" });
    expect(childRow?.querySelector('[data-today-task-relationship="subtask"]'))
      .toHaveTextContent("하위 작업");
    expect(childRow).toHaveTextContent(`상위: ${parent.title}`);
    expect(childRow?.querySelector('[data-today-task-completion-descendant-count="1"]'))
      .toHaveTextContent("함께 완료할 하위 작업 1개");
    expect(within(childRow as HTMLElement).queryByRole("button", {
      name: `${child.title} 순서 변경`,
    })).not.toBeInTheDocument();
    expect(hiddenParentChildRow).toHaveAttribute("data-today-task-depth", "0");
    expect(hiddenParentChildRow).toHaveAttribute("data-today-task-visual-depth", "1");
    expect(hiddenParentChildRow).toHaveTextContent("상위: 목록 밖 상위 작업");
    expect(within(hiddenParentChildRow as HTMLElement).queryByRole("button", {
      name: `${hiddenParentChild.title} 순서 변경`,
    })).not.toBeInTheDocument();
  });

  it("preserves task hierarchy context while closing the day", () => {
    const parent: TodayTaskSummary = {
      ...routine,
      id: "day-close-parent",
      title: "마감 상위 작업",
      parentTaskId: null,
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      position: 2,
      children: [],
    };
    const child: TodayTaskSummary = {
      ...parent,
      id: "day-close-child",
      title: "마감 하위 작업",
      parentTaskId: parent.id,
      position: 0,
    };

    render(createElement(TodayPlanner, {
      tasks: [child, parent],
      completedTasks: [],
      hierarchyContext: {
        [parent.id]: { parentTitle: null, completionDescendantCount: 1 },
        [child.id]: { parentTitle: parent.title, completionDescendantCount: 0 },
      },
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    fireEvent.click(screen.getByRole("button", { name: "하루 마감" }));
    const dialog = screen.getByRole("dialog", { name: "하루 마감 · 1/3" });
    fireEvent.click(within(dialog).getByRole("button", { name: "다음" }));

    const parentRow = dialog.querySelector(`[data-day-close-task-id="${parent.id}"]`);
    const childRow = dialog.querySelector(`[data-day-close-task-id="${child.id}"]`);
    expect(parentRow).toHaveAttribute("data-day-close-task-depth", "0");
    expect(parentRow?.nextElementSibling).toBe(childRow);
    expect(parentRow?.querySelector('[data-today-task-completion-descendant-count="1"]'))
      .toHaveTextContent("함께 완료할 하위 작업 1개");
    expect(childRow).toHaveAttribute("data-day-close-task-depth", "1");
    expect(childRow).toHaveAttribute("data-day-close-task-visual-depth", "1");
    expect(childRow).toHaveStyle({ paddingLeft: "1.25rem" });
    expect(childRow?.querySelector('[data-today-task-relationship="subtask"]'))
      .toHaveTextContent("하위 작업");
    expect(childRow).toHaveTextContent(`상위: ${parent.title}`);
  });

  it("removes a task immediately when task detail reports its deletion", () => {
    const manualTask: TodayTaskSummary = {
      ...routine,
      id: "deleted-from-detail",
      title: "상세에서 삭제할 작업",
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

    fireEvent.click(screen.getByRole("button", {
      name: "상세에서 삭제할 작업 상세 열기",
    }));
    fireEvent.click(screen.getByRole("button", {
      name: "현재 작업 삭제 시뮬레이션",
    }));

    expect(screen.queryByText("상세에서 삭제할 작업")).not.toBeInTheDocument();
    expect(screen.queryByText("상세 패널: 상세에서 삭제할 작업")).not.toBeInTheDocument();
  });

  it("shows project color and area without replacing Today controls", () => {
    const classifiedTask: TodayTaskSummary = {
      ...routine,
      id: "classified-task",
      title: "분류된 작업",
      projectId: "project-1",
      projectName: "건강 프로젝트",
      projectColor: "#db2777",
      areaId: "area-1",
      areaName: "건강",
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      children: [],
    };

    render(createElement(TodayPlanner, {
      tasks: [classifiedTask],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    const row = screen.getByRole("button", { name: "분류된 작업 상세 열기" })
      .closest("[data-today-task-kind]");
    expect(row).not.toBeNull();
    const project = within(row as HTMLElement).getByText("건강 프로젝트");
    expect(project.querySelector("svg")).toHaveStyle({ color: "#db2777" });
    expect(within(row as HTMLElement).getByLabelText("영역 건강"))
      .toHaveTextContent("건강");
    expect(within(row as HTMLElement).getByRole("button", { name: "빈 시간 배치" }))
      .toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole("button", { name: "내일" }))
      .toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole("button", { name: "Inbox" }))
      .toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole("button", { name: "분류된 작업 순서 변경" }))
      .toBeInTheDocument();
  });

  it("requires an explicit duration before placing an unestimated task", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-07-22T00:00:00Z"));
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ timeBlock: { id: "block-1" } }, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const unestimatedTask: TodayTaskSummary = {
      ...routine,
      id: "unestimated-task",
      title: "시간 없는 작업",
      durationMinutes: null,
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      children: [],
    };

    render(createElement(TodayPlanner, {
      tasks: [unestimatedTask],
      completedTasks: [],
      freeSlots: [{
        startsAt: "2026-07-22T00:00:00.000Z",
        endsAt: "2026-07-22T02:00:00.000Z",
        startMinute: 540,
        endMinute: 660,
        durationMinutes: 120,
      }],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    fireEvent.click(screen.getByRole("button", { name: "시간 선택 후 배치" }));
    expect(screen.getByRole("dialog", { name: "빈 시간에 작업 배치" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "30분" }));
    fireEvent.click(screen.getByRole("button", { name: "가장 빠른 빈 시간에 배치" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    const payload = JSON.parse(String(request.body)) as {
      taskId: string;
      startsAt: string;
      endsAt: string;
    };
    expect(payload.taskId).toBe("unestimated-task");
    expect(new Date(payload.endsAt).getTime() - new Date(payload.startsAt).getTime())
      .toBe(30 * 60_000);
    expect(request.method).toBe("POST");
  });

  it("does not claim free capacity or offer placement while Calendar is unavailable", () => {
    render(createElement(TodayPlanner, {
      tasks: [{ ...routine, seriesId: null, children: [] }],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      calendarAvailable: false,
      canScheduleTasks: false,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    expect(screen.getByText("계산 보류")).toBeInTheDocument();
    expect(screen.getByText("일정이 확인되지 않아 여유 시간과 추천 빈 시간을 표시하지 않습니다."))
      .toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Calendar 설정" }))
      .toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("button", { name: "빈 시간 배치" }))
      .not.toBeInTheDocument();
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

  it("keeps the routine open after completing its final inline item", async () => {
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
      expect(screen.getByRole("checkbox", {
        name: "턱걸이 + 딥스 루틴 완료 상태",
      })).toBeChecked();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("checkbox", { name: "운동 루틴 완료 상태" }))
      .not.toBeChecked();
    expect(screen.getByText("운동 루틴", { exact: true })).toBeInTheDocument();
    expect(document.querySelector("[data-today-completed]")).toBeNull();
  });

  it("confirms and removes only the carried routine from Today", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      removedTaskIds: [routine.id],
      removedCount: 1,
      createdCount: 1,
    }));
    vi.stubGlobal("fetch", fetchMock);
    const manualTask: TodayTaskSummary = {
      ...routine,
      id: "manual-task",
      title: "유지할 일반 업무",
      seriesId: null,
      seriesOccurrenceAt: null,
      carryoverDays: 0,
      children: [],
    };

    render(createElement(TodayPlanner, {
      tasks: [routine, manualTask],
      completedTasks: [],
      freeSlots: [],
      busyMinutes: 0,
      workMinutes: 720,
      today: "2026-07-22",
      tomorrow: "2026-07-23",
      timeZone: "Asia/Seoul",
    }));

    fireEvent.click(screen.getByRole("button", { name: "이월업무 제거" }));
    const dialog = screen.getByRole("alertdialog", {
      name: "이월 업무 1개를 제거할까요?",
    });
    expect(within(dialog).getByText(/시간 블록도 함께 삭제/))
      .toBeInTheDocument();
    expect(within(dialog).getByText(/일반 업무와 반복 설정은 유지/))
      .toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", {
      name: "이월 업무 제거",
    }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/tasks/carryovers",
        expect.objectContaining({ method: "DELETE" }),
      );
      expect(screen.queryByText("운동 루틴")).not.toBeInTheDocument();
      expect(screen.getByText("유지할 일반 업무")).toBeInTheDocument();
      expect(toast.success)
        .toHaveBeenCalledWith("이월 업무 1개를 제거했습니다.");
      expect(refresh).toHaveBeenCalledOnce();
    });
  });

  it("shows and reopens completed tasks supplied by the Today server query", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ task: {} }));
    vi.stubGlobal("fetch", fetchMock);
    render(createElement(TodayPlanner, {
      tasks: [],
      completedTasks: [{
        ...routine,
        status: "done",
        projectId: "project-1",
        projectName: "건강 프로젝트",
        projectColor: "#db2777",
        areaId: "area-1",
        areaName: "건강",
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
    expect(within(completedHistory as HTMLElement).getByText("건강 프로젝트"))
      .toBeInTheDocument();
    expect(within(completedHistory as HTMLElement).getByLabelText("영역 건강"))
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

it("accepts same-ID server title and duration changes while an open detail stays open", () => {
  const props = { tasks: [routine], completedTasks: [], freeSlots: [], busyMinutes: 0, workMinutes: 120, today: "2026-07-22", tomorrow: "2026-07-23", timeZone: "Asia/Seoul" };
  const { rerender } = render(createElement(TodayPlanner, props));
  fireEvent.click(screen.getByRole("button", { name: "운동 루틴 상세 열기" }));
  rerender(createElement(TodayPlanner, { ...props, tasks: [{ ...routine, title: "갱신한 루틴", durationMinutes: 100 }] }));
  expect(screen.getByText("상세 패널: 갱신한 루틴")).toBeInTheDocument();
  expect(screen.getByText("20분 여유")).toBeInTheDocument();
});

it("includes hidden work in capacity and prevents a misleading whole-day closure", () => {
  render(createElement(TodayPlanner, { tasks: [], completedTasks: [], hiddenDemand: [{ id: "hidden", status: "active", durationMinutes: 90 }], freeSlots: [], busyMinutes: 0, workMinutes: 120, today: "2026-07-22", tomorrow: "2026-07-23", timeZone: "Asia/Seoul" }));
  expect(screen.getByText("30분 여유")).toBeInTheDocument();
  expect(screen.queryByText("오늘 계획한 작업이 없습니다.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "하루 마감" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.getByRole("button", { name: "마감 완료" })).toBeDisabled();
  expect(screen.queryByText("오늘의 일반 작업을 모두 정리했습니다.")).not.toBeInTheDocument();
});

it.each(["waiting", "someday"] as const)("hides invalid Inbox transitions for %s tasks", (status) => {
  render(createElement(TodayPlanner, { tasks: [{ ...routine, seriesId: null, status, children: [] }], completedTasks: [], freeSlots: [], busyMinutes: 0, workMinutes: 120, today: "2026-07-22", tomorrow: "2026-07-23", timeZone: "Asia/Seoul" }));
  expect(screen.queryByRole("button", { name: /^Inbox$/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "하루 마감" }));
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(screen.queryByRole("button", { name: /^Inbox$/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "운동 루틴 계획일 연기" })).toBeInTheDocument();
});
