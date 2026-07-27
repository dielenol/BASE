/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";

import { InboxTaskPanel } from "@/components/inbox-task-panel";

const { acknowledgeTasks, captureTask, toast } = vi.hoisted(() => ({
  acknowledgeTasks: vi.fn(),
  captureTask: vi.fn(),
  toast: {
    error: vi.fn(),
    info: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/components/inbox-sync-provider", () => ({
  useInboxSync: () => ({ acknowledgeTasks, captureTask, pendingTasks: [] }),
}));

vi.mock("sonner", () => ({ toast }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("InboxTaskPanel inline capture", () => {
  it("captures a trimmed title once and keeps the input ready for another task", async () => {
    let resolveCapture!: (value: { outcome: "synced" }) => void;
    captureTask.mockImplementation(() => new Promise((resolve) => {
      resolveCapture = resolve;
    }));
    render(createElement(InboxTaskPanel, {
      projects: [],
      tasks: [],
      timeZone: "Asia/Seoul",
    }));

    const form = screen.getByRole("form", { name: "인박스 바로 추가" });
    const input = screen.getByLabelText("인박스에 바로 추가할 작업 제목");
    fireEvent.change(input, { target: { value: "  다음 작업  " } });
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(captureTask).toHaveBeenCalledOnce();
    expect(captureTask).toHaveBeenCalledWith("다음 작업");
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute("readonly");

    resolveCapture({ outcome: "synced" });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("인박스에 추가했습니다."));
    expect(input).not.toHaveAttribute("readonly");
  });

  it("restores the submitted title when capture fails", async () => {
    captureTask.mockRejectedValue(new Error("저장 실패"));
    render(createElement(InboxTaskPanel, {
      projects: [],
      tasks: [],
      timeZone: "Asia/Seoul",
    }));

    const input = screen.getByLabelText("인박스에 바로 추가할 작업 제목");
    fireEvent.change(input, { target: { value: "복구할 작업" } });
    fireEvent.submit(screen.getByRole("form", { name: "인박스 바로 추가" }));

    await waitFor(() => expect(input).toHaveValue("복구할 작업"));
    expect(toast.error).toHaveBeenCalledWith("저장 실패");
  });
});
