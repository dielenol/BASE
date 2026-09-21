/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CalendarBoard } from "@/components/calendar-board";
import type { TaskSummary } from "@/modules/tasks/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);
const tasks: TaskSummary[] = Array.from({ length: 35 }, (_, index) => ({ id: `task-${index}`, title: `배치 작업 ${String(index).padStart(2, "0")}`, notes: null, status: "active", priority: 0, plannedOn: null, dueOn: null, durationMinutes: 30, waitingFor: null, projectId: "project", projectName: "계획", projectColor: "#64748b", areaId: null, areaName: null, parentTaskId: null, seriesId: null, seriesOccurrenceAt: null, recurrenceSchedule: null, carryoverDays: 0, position: index, completedAt: null, deletedAt: null, createdAt: "2026-09-22T00:00:00Z" }));

describe("calendar task tray", () => {
  it("reveals work beyond thirty tasks and searches the entire collection", () => {
    render(createElement(CalendarBoard, { view: "day", days: ["2026-09-22"], events: [], tasks, calendars: [{ id: "calendar", name: "Life OS", color: "#64748b", kind: "life_os", isSelected: true }], timeZone: "Asia/Seoul", initialNow: "2026-09-22T00:00:00Z", health: { status: "healthy", connected: true, canReadEvents: true, canScheduleTasks: true, title: "연결됨", message: "", lastSyncedAt: null } }));
    expect(screen.queryByText("배치 작업 34")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "작업 더 보기 (30/35)" }));
    expect(screen.getByText("배치 작업 34")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("배치 작업 검색"), { target: { value: "34" } });
    expect(screen.getByText("배치 작업 34")).toBeInTheDocument();
    expect(screen.queryByText("배치 작업 00")).not.toBeInTheDocument();
  });
});
