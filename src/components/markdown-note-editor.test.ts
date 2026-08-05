/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";

import { MarkdownNoteEditor } from "@/components/markdown-note-editor";

afterEach(cleanup);

describe("MarkdownNoteEditor", () => {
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
});
