/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

afterEach(cleanup);

describe("DialogContent outside interaction", () => {
  it("keeps the default outside-dismiss behavior for informational dialogs", async () => {
    render(createElement(DraftDialog));

    fireEvent.click(screen.getByRole("button", { name: "등록 열기" }));
    await screen.findByRole("dialog", { name: "새 항목" });
    const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
    expect(overlay).not.toBeNull();

    fireEvent.pointerDown(overlay!);
    fireEvent.click(overlay!);

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "새 항목" })).not.toBeInTheDocument();
    });
  });

  it("protects an in-progress form from backdrop dismissal", async () => {
    render(createElement(DraftDialog, { preventOutsideDismiss: true }));

    fireEvent.click(screen.getByRole("button", { name: "등록 열기" }));
    const input = await screen.findByRole("textbox", { name: "제목" });
    fireEvent.change(input, { target: { value: "작성 중인 내용" } });
    const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
    expect(overlay).not.toBeNull();

    fireEvent.pointerDown(overlay!);
    fireEvent.click(overlay!);

    expect(screen.getByRole("dialog", { name: "새 항목" })).toBeInTheDocument();
    expect(input).toHaveValue("작성 중인 내용");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "새 항목" })).toBeNull());
  });
});

function DraftDialog({ preventOutsideDismiss = false }: { preventOutsideDismiss?: boolean }) {
  const [open, setOpen] = useState(false);
  return createElement(
    Dialog,
    { open, onOpenChange: setOpen },
    createElement(
      DialogTrigger,
      { asChild: true },
      createElement("button", { type: "button" }, "등록 열기"),
    ),
    createElement(
      DialogContent,
      { preventOutsideDismiss },
      createElement(DialogTitle, null, "새 항목"),
      createElement(DialogDescription, null, "저장 전 입력을 보호합니다."),
      createElement("label", { htmlFor: "draft-title" }, "제목"),
      createElement(Input, { id: "draft-title" }),
    ),
  );
}
