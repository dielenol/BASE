/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { KnowledgeIconPicker } from "@/components/knowledge-icon-picker";

afterEach(cleanup);

const PICKER_LABEL = "페이지 아이콘 선택";

describe("KnowledgeIconPicker", () => {
  it("selects a labeled SVG by keyboard and submits its value through the form", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const { container } = render(createElement("form", null,
      createElement(KnowledgeIconPicker, {
        defaultValue: "📚",
        label: PICKER_LABEL,
        name: "icon",
        onValueChange,
      }),
    ));
    const trigger = screen.getByRole("button", { name: PICKER_LABEL });
    const form = container.querySelector("form")!;

    expect(new FormData(form).get("icon")).toBe("📚");
    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard("{Enter}");
    const book = screen.getByRole("button", { name: "독서 아이콘 선택" });
    expect(book).toHaveTextContent("독서");
    expect(book).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "📚 아이콘 선택" })).toHaveAttribute("aria-pressed", "true");
    book.focus();
    await user.keyboard("{Enter}");

    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("svg:book");
    expect(new FormData(form).get("icon")).toBe("svg:book");
    expect(trigger.querySelector("svg[data-knowledge-icon='svg:book']")).toBeVisible();
    await waitFor(() => expect(trigger).toHaveFocus());

    await user.click(trigger);
    expect(screen.getByRole("button", { name: "독서 아이콘 선택" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: "아이콘 직접 입력" })).toHaveValue("");
  });

  it("updates a controlled value from uploaded image to SVG, then to text and emoji", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onImageRemove = vi.fn();

    function ControlledPicker() {
      const [value, setValue] = useState<string | null>("svg:book");
      const [imageAssetId, setImageAssetId] = useState<string | null>("asset-1");

      return createElement(KnowledgeIconPicker, {
        value,
        imageAssetId,
        onImageRemove,
        onValueChange(nextValue) {
          onValueChange(nextValue);
          setValue(nextValue);
          setImageAssetId(null);
        },
        label: PICKER_LABEL,
      });
    }

    render(createElement(ControlledPicker));
    const trigger = screen.getByRole("button", { name: PICKER_LABEL });
    expect(trigger.querySelector("img")).toHaveAttribute("src", "/api/v1/knowledge/assets/asset-1");
    await user.click(trigger);
    expect(screen.getByRole("button", { name: "독서 아이콘 선택" })).toHaveAttribute("aria-pressed", "false");
    await user.click(screen.getByRole("button", { name: "지도 아이콘 선택" }));

    expect(onValueChange).toHaveBeenCalledExactlyOnceWith("svg:map");
    expect(onImageRemove).not.toHaveBeenCalled();
    expect(trigger.querySelector("img")).toBeNull();
    expect(trigger.querySelector("svg[data-knowledge-icon='svg:map']")).toBeVisible();

    await user.click(trigger);
    const initialInput = screen.getByRole("textbox", { name: "아이콘 직접 입력" });
    expect(initialInput).toHaveValue("");
    await user.type(initialInput, "svg:book");
    expect(initialInput).toHaveValue("svg:book");
    await user.keyboard("{Escape}");
    await user.click(trigger);
    const input = screen.getByRole("textbox", { name: "아이콘 직접 입력" });
    expect(input).toHaveValue("");
    await user.type(input, "svg:bookcase");
    expect(onValueChange).toHaveBeenLastCalledWith("svg:bookcase");
    expect(input).toHaveValue("svg:bookcase");
    expect(trigger).toHaveTextContent("svg:bookcase");
    expect(trigger.querySelector("svg")).toBeNull();
    await user.click(screen.getByRole("button", { name: "🏝️ 아이콘 선택" }));
    expect(trigger).toHaveTextContent("🏝️");

    await user.click(trigger);
    expect(screen.getByRole("textbox", { name: "아이콘 직접 입력" })).toHaveValue("🏝️");
    await user.click(screen.getByRole("button", { name: "아이콘 지우기" }));
    expect(onValueChange).toHaveBeenLastCalledWith(null);
    expect(screen.getByRole("textbox", { name: "아이콘 직접 입력" })).toHaveValue("");
  });

  it("disables the open picker while an image upload is pending", async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const props = {
      label: PICKER_LABEL,
      onValueChange,
      onImageUpload: vi.fn(),
      onImageRemove: vi.fn(),
      imageAssetId: "asset-1",
    };
    const { rerender } = render(createElement(KnowledgeIconPicker, props));
    const trigger = screen.getByRole("button", { name: PICKER_LABEL });
    await user.click(trigger);

    rerender(createElement(KnowledgeIconPicker, { ...props, uploadingImage: true }));

    const svg = screen.getByRole("button", { name: "독서 아이콘 선택" });
    const emoji = screen.getByRole("button", { name: "📚 아이콘 선택" });
    const input = screen.getByRole("textbox", { name: "아이콘 직접 입력" });
    const clear = screen.getByRole("button", { name: "아이콘 지우기" });
    expect(trigger).toBeDisabled();
    expect(svg).toBeDisabled();
    expect(emoji).toBeDisabled();
    expect(input).toBeDisabled();
    expect(clear).toBeDisabled();
    expect(screen.getByRole("button", { name: "이미지 교체" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "커스텀 이미지 제거" })).toBeDisabled();
    await user.click(svg);
    await user.click(emoji);
    await user.type(input, "A");
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
