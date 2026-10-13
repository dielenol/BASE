/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TaskFilterBar } from "@/components/task-filter-bar";

vi.mock("next/link", () => ({ default: ({ onClick, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => h("a", { ...props, onClick: (event: React.MouseEvent<HTMLAnchorElement>) => { event.preventDefault(); onClick?.(event); } }, children) }));
afterEach(cleanup);
const base = { view: "all", query: "검색", projectId: "one", group: "project" as const, sort: "title" as const, completed: false, projects: [{ id: "one", name: "첫 프로젝트" }], tags: [] };

describe("task filter URL reconciliation", () => {
  it("updates visible inputs and submitted selects on reset, tabs and back", () => {
    const { rerender, container } = render(h(TaskFilterBar, base));
    expect(screen.getAllByRole("combobox", { name: "프로젝트 필터" })[0]).toHaveTextContent("첫 프로젝트");
    fireEvent.change(screen.getAllByLabelText("작업 검색")[1], { target: { value: "미적용 검색" } });
    const cleared = { ...base, view: "waiting", query: undefined, projectId: undefined, group: "none" as const, sort: "priority" as const };
    rerender(h(TaskFilterBar, cleared));
    for (const input of screen.getAllByLabelText("작업 검색")) expect(input).toHaveValue("");
    expect(screen.getAllByRole("combobox", { name: "프로젝트 필터" })[0]).toHaveTextContent("전체 프로젝트");
    expect(container.querySelector('input[name="projectId"]')).toHaveValue("");
    rerender(h(TaskFilterBar, base));
    expect(screen.getAllByLabelText("작업 검색")[1]).toHaveValue("검색");
    expect(container.querySelector('input[name="projectId"]')).toHaveValue("one");
  });
  it("clears unsaved edits when resetting an already default URL", () => {
    render(h(TaskFilterBar, { ...base, query: undefined, projectId: undefined, group: "none", sort: "priority" }));
    fireEvent.change(screen.getAllByLabelText("작업 검색")[1], { target: { value: "미적용" } });
    fireEvent.click(screen.getByRole("link", { name: "초기화" }));
    expect(screen.getAllByLabelText("작업 검색")[1]).toHaveValue("");
  });
});
