/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HabitCompletion } from "./habit-completion";
import { TaskHierarchyActionProvider } from "@/components/task-hierarchy-action-provider";
import type { HabitSummary } from "@/modules/habits/types";
const { refresh, toastError } = vi.hoisted(() => ({ refresh: vi.fn(), toastError: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
const habit: HabitSummary = { id: "habit", seriesId: "series", title: "운동 습관", rrule: "FREQ=DAILY", startsOn: "2026-10-12", goalId: null, goalTitle: null, archived: false, seriesActive: true, targetDays: 3, nextTargetDays: 3, weekStart: "2026-10-12", nextWeekStart: "2026-10-19", completedDates: [], todayTask: { id: "routine-root", title: "운동 습관", done: false } };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function renderHabit(done = false) { return render(createElement(TaskHierarchyActionProvider, null, createElement(HabitCompletion, { habit: { ...habit, todayTask: { ...habit.todayTask!, done } } }))); }
function hierarchyResponse(nextStatus: "done" | "active") {
  return new Response(JSON.stringify({ error: "HIERARCHY_CONFIRMATION_REQUIRED", details: { kind: "task-hierarchy-action", action: "status", subjectTitle: "운동 습관", descendantCount: 1, nextStatus, ...(nextStatus === "active" ? { allowSelfOnly: true } : {}) } }), { status: 409 });
}
describe("habit completion shares task hierarchy confirmation", () => {
  it("confirms and completes the repeating root with its unfinished child", async () => {
    const state = { root: "active", child: "active" };
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const input = JSON.parse(init.body as string) as { status: string; cascade?: boolean };
      if (input.cascade === undefined) return hierarchyResponse("done");
      if (input.cascade) { state.root = input.status; state.child = input.status; }
      return Response.json({ task: { id: "routine-root", status: state.root } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderHabit();
    fireEvent.click(screen.getByRole("button", { name: "운동 습관 오늘 완료" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("하위 작업 1개도 완료 처리할까요?")).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "이 작업만 다시 열기" })).not.toBeInTheDocument();
    expect(state).toEqual({ root: "active", child: "active" });
    fireEvent.click(within(dialog).getByRole("button", { name: "모두 완료" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({ status: "done" });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({ status: "done", cascade: true });
    expect(state).toEqual({ root: "done", child: "done" });
    expect(toastError).not.toHaveBeenCalled();
  });
  it("cancels confirmation without retrying or refreshing", async () => {
    const fetchMock = vi.fn(async () => hierarchyResponse("done"));
    vi.stubGlobal("fetch", fetchMock);
    renderHabit();
    fireEvent.click(screen.getByRole("button", { name: "운동 습관 오늘 완료" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("uses the self-only choice only when the task API permits reopening", async () => {
    const state = { root: "done", child: "done" };
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const input = JSON.parse(init.body as string) as { status: string; cascade?: boolean };
      if (input.cascade === undefined) return hierarchyResponse("active");
      state.root = input.status;
      if (input.cascade) state.child = input.status;
      return Response.json({ task: { id: "routine-root", status: state.root } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderHabit(true);
    fireEvent.click(screen.getByRole("button", { name: "운동 습관 완료 취소" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "이 작업만 다시 열기" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string)).toEqual({ status: "active", cascade: false });
    expect(state).toEqual({ root: "active", child: "done" });
  });
});
