/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { MarkdownNoteEditor } from "@/components/markdown-note-editor";

afterEach(cleanup);

describe("MarkdownNoteEditor", () => {
  it("reports edits and formatting to controlled career forms and accepts refreshed content", () => {
    const onValueChange = vi.fn();
    const props = { id: "case", name: "solution", defaultValue: "", value: "해결", onValueChange, maxLength: 20_000 };
    const view = render(createElement(MarkdownNoteEditor, props));
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "바뀐 해결" } });
    expect(onValueChange).toHaveBeenLastCalledWith("바뀐 해결");
    view.rerender(createElement(MarkdownNoteEditor, { ...props, value: "갱신" }));
    expect(textarea).toHaveValue("갱신");
    textarea.setSelectionRange(0, 2);
    fireEvent.click(screen.getByRole("button", { name: "굵게" }));
    expect(onValueChange).toHaveBeenLastCalledWith("**갱신**");
  });
  it("adds markdown emphasis around the selected text", () => {
    render(createElement(MarkdownNoteEditor, {
      id: "notes",
      name: "notes",
      defaultValue: "중요한 목표",
      maxLength: 20_000,
    }));
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    textarea.focus();
    textarea.setSelectionRange(0, 3);

    fireEvent.click(screen.getByRole("button", { name: "굵게" }));

    expect(textarea).toHaveValue("**중요한** 목표");
  });

  it("renders headings, emphasis, lists, quotes, and dividers in preview", () => {
    render(createElement(MarkdownNoteEditor, {
      id: "notes",
      name: "notes",
      defaultValue: "## 목표\n**꾸준히** 운동하기\n\n- 스쿼트\n- 걷기\n\n> 무리하지 않기\n\n---",
      maxLength: 20_000,
    }));

    fireEvent.click(screen.getByRole("button", { name: "미리보기" }));

    const preview = screen.getByRole("region", { name: "메모 미리보기" });
    expect(within(preview).getByRole("heading", { name: "목표" })).toBeInTheDocument();
    expect(within(preview).getByText("꾸준히", { selector: "strong" })).toBeInTheDocument();
    expect(within(preview).getByRole("list")).toHaveTextContent("스쿼트걷기");
    expect(within(preview).getByText("무리하지 않기").closest("blockquote")).toBeInTheDocument();
    expect(preview.querySelector("hr")).toBeInTheDocument();
  });

  it("keeps the markdown value available to the parent form while previewing", () => {
    render(createElement("form", { "aria-label": "작업" },
      createElement(MarkdownNoteEditor, {
        id: "notes",
        name: "notes",
        defaultValue: "**저장할 메모**",
        maxLength: 20_000,
      }),
    ));

    fireEvent.click(screen.getByRole("button", { name: "미리보기" }));

    const form = screen.getByRole("form", { name: "작업" }) as HTMLFormElement;
    expect(new FormData(form).get("notes")).toBe("**저장할 메모**");
  });

  it("converts pasted rich text into markdown", () => {
    render(createElement(MarkdownNoteEditor, {
      id: "notes",
      name: "notes",
      defaultValue: "",
      maxLength: 20_000,
    }));
    const textarea = screen.getByRole("textbox");

    fireEvent.paste(textarea, {
      clipboardData: {
        getData: (type: string) => type === "text/html"
          ? "<h2>2주차 — 기본 루틴 완성</h2><h3>실행</h3><ul><li><strong>A·B운동</strong> 기본 운동량</li><li>카프 레이즈 8회 × 3세트</li></ul><h3>통과 기준</h3><p>다음 날 통증이 없으면 진행</p>"
          : "2주차 — 기본 루틴 완성\n실행\nA·B운동 기본 운동량",
      },
    });

    expect(textarea).toHaveValue([
      "## 2주차 — 기본 루틴 완성",
      "",
      "### 실행",
      "",
      "- **A·B운동** 기본 운동량",
      "- 카프 레이즈 8회 × 3세트",
      "",
      "### 통과 기준",
      "",
      "다음 날 통증이 없으면 진행",
    ].join("\n"));

    fireEvent.click(screen.getByRole("button", { name: "미리보기" }));
    const preview = screen.getByRole("region", { name: "메모 미리보기" });
    expect(within(preview).getByRole("heading", { name: "2주차 — 기본 루틴 완성" })).toBeInTheDocument();
    expect(within(preview).getByText("A·B운동", { selector: "strong" })).toBeInTheDocument();
    expect(within(preview).getByRole("list")).toHaveTextContent("카프 레이즈 8회 × 3세트");
  });
});
