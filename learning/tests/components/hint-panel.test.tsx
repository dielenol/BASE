import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HintPanel } from "@learning/components/assignments/hint-panel";

const fetchMock = vi.fn<typeof fetch>();

function controlledStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
    },
    cancel,
  });
  return { body, controller, cancel };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("HintPanel", () => {
  it("keeps the requested level fixed while streaming, decodes split Korean bytes and releases the reader", async () => {
    const user = userEvent.setup();
    const stream = controlledStream();
    fetchMock.mockResolvedValue(new Response(stream.body));
    render(
      <StrictMode>
        <HintPanel assignmentId="assignment-1" />
      </StrictMode>,
    );
    await user.click(screen.getByRole("button", { name: "2 · 접근법" }));
    fireEvent.change(screen.getByLabelText("막힌 지점 (선택)"), {
      target: { value: "에러를 어떻게 처리하나요?" },
    });
    await user.click(
      screen.getByRole("button", { name: "2 · 접근법 힌트 보기" }),
    );

    expect(screen.getByRole("button", { name: "힌트 생성 중" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "1 · 개념" })).toBeDisabled();
    expect(screen.getByLabelText("막힌 지점 (선택)")).toHaveAttribute(
      "readonly",
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({
      assignmentId: "assignment-1",
      level: 2,
      learnerQuestion: "에러를 어떻게 처리하나요?",
    });

    const bytes = new TextEncoder().encode("한글");
    await act(async () => {
      stream.controller.enqueue(bytes.slice(0, 2));
    });
    await act(async () => {
      stream.controller.enqueue(bytes.slice(2, 4));
    });
    expect(screen.getByText("한", { exact: true })).toBeVisible();
    await act(async () => {
      stream.controller.enqueue(bytes.slice(4));
      stream.controller.close();
    });
    expect(await screen.findByText("한글", { exact: true })).toBeVisible();
    expect(stream.body.locked).toBe(false);
    expect(stream.cancel).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "2 · 접근법 힌트 보기" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "2 · 접근법" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("flushes a final incomplete UTF-8 sequence instead of silently dropping it", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([0xed, 0x95]));
        controller.close();
      },
    });
    fetchMock.mockResolvedValue(new Response(stream));
    render(<HintPanel assignmentId="assignment-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "1 · 개념 힌트 보기" }),
    );
    expect(await screen.findByText("�", { exact: true })).toBeVisible();
    expect(stream.locked).toBe(false);
  });

  it("aborts the fetch, cancels a pending read and releases its lock on unmount", async () => {
    const stream = controlledStream();
    fetchMock.mockResolvedValue(new Response(stream.body));
    const { unmount } = render(<HintPanel assignmentId="assignment-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "1 · 개념 힌트 보기" }),
    );
    await waitFor(() => expect(stream.body.locked).toBe(true));
    const signal = fetchMock.mock.calls[0][1]!.signal!;

    unmount();
    expect(signal.aborted).toBe(true);
    await waitFor(() => expect(stream.body.locked).toBe(false));
    expect(stream.cancel).toHaveBeenCalledTimes(1);
  });

  it("resets on assignment change and discards a late response even when fetch ignores abort", async () => {
    let resolveOldResponse!: (response: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOldResponse = resolve;
        }),
    );
    const oldStream = controlledStream();
    const { rerender } = render(<HintPanel assignmentId="assignment-1" />);
    await userEvent.click(screen.getByRole("button", { name: "3 · 의사코드" }));
    fireEvent.change(screen.getByLabelText("막힌 지점 (선택)"), {
      target: { value: "이전 과제 질문" },
    });
    await userEvent.click(
      screen.getByRole("button", { name: "3 · 의사코드 힌트 보기" }),
    );
    const oldSignal = fetchMock.mock.calls[0][1]!.signal!;

    rerender(<HintPanel assignmentId="assignment-2" />);
    expect(oldSignal.aborted).toBe(true);
    expect(screen.getByLabelText("막힌 지점 (선택)")).toHaveValue("");
    fetchMock.mockResolvedValueOnce(new Response("새 과제의 힌트"));
    await userEvent.click(
      screen.getByRole("button", { name: "1 · 개념 힌트 보기" }),
    );
    expect(await screen.findByText("새 과제의 힌트")).toBeVisible();

    await act(async () => {
      resolveOldResponse(new Response(oldStream.body));
    });
    expect(oldStream.cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText("새 과제의 힌트")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "1 · 개념 힌트 보기" }),
    ).toBeEnabled();
  });

  it("shows stream failures, releases the reader and allows a fresh retry", async () => {
    const stream = controlledStream();
    fetchMock.mockResolvedValueOnce(new Response(stream.body));
    render(<HintPanel assignmentId="assignment-1" />);
    await userEvent.click(
      screen.getByRole("button", { name: "1 · 개념 힌트 보기" }),
    );
    await act(async () => {
      stream.controller.enqueue(new TextEncoder().encode("중단된 힌트"));
    });
    await act(async () => {
      stream.controller.error(new Error("연결이 끊어졌습니다."));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "연결이 끊어졌습니다.",
    );
    expect(stream.body.locked).toBe(false);

    fetchMock.mockResolvedValueOnce(new Response("다시 생성한 힌트"));
    await userEvent.click(
      screen.getByRole("button", { name: "1 · 개념 힌트 보기" }),
    );
    expect(await screen.findByText("다시 생성한 힌트")).toBeVisible();
    expect(screen.queryByText("중단된 힌트")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
