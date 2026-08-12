/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SearchableSelect } from "@/components/ui/searchable-select";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SearchableSelect", () => {
  it("filters options and submits the selected value with a form", () => {
    const onValueChange = vi.fn();
    render(createElement(
      "form",
      { "aria-label": "검색 선택기 테스트" },
      createElement(SearchableSelect, {
        name: "projectId",
        ariaLabel: "프로젝트",
        defaultValue: "project-1",
        onValueChange,
        searchPlaceholder: "프로젝트 검색",
        options: [
          { value: "project-1", label: "건강 관리" },
          { value: "project-2", label: "여름 여행", keywords: ["휴가"] },
        ],
      }),
    ));

    fireEvent.click(screen.getByRole("combobox", { name: "프로젝트" }));
    fireEvent.change(screen.getByPlaceholderText("프로젝트 검색"), {
      target: { value: "휴가" },
    });

    expect(screen.queryByRole("option", { name: "건강 관리" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "여름 여행" }));

    expect(onValueChange).toHaveBeenCalledWith("project-2");
    expect(screen.getByRole("combobox", { name: "프로젝트" })).toHaveTextContent("여름 여행");
    expect(new FormData(screen.getByRole("form") as HTMLFormElement).get("projectId")).toBe("project-2");
  });

  it("shows an empty result message", () => {
    render(createElement(
      SearchableSelect,
      {
        ariaLabel: "영역",
        searchPlaceholder: "영역 검색",
        emptyMessage: "검색된 영역이 없습니다.",
        options: [{ value: "area-1", label: "건강" }],
      },
    ));

    fireEvent.click(screen.getByRole("combobox", { name: "영역" }));
    fireEvent.change(screen.getByPlaceholderText("영역 검색"), {
      target: { value: "업무" },
    });

    expect(screen.getByText("검색된 영역이 없습니다.")).toBeVisible();
  });
});
