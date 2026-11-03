/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement, Fragment, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentChatLauncher, AgentChatPage, AgentChatProvider } from "./agent-chat-provider";

const route = vi.hoisted(() => ({ pathname: "/tasks" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
vi.mock("next/link", () => ({ default: ({ children, onClick, ...props }: ComponentProps<"a">) => createElement("a", { ...props, onClick: (event) => { event.preventDefault(); onClick?.(event); } }, children) }));
const first = { id: "conversation-1", title: "첫 대화", createdAt: "2026-10-18", updatedAt: "2026-10-18" };
const second = { ...first, id: "conversation-2", title: "다른 대화" };
const queued = { id: "run-1", status: "queued", prompt: "내 질문", result: null, context: { tasks: [] } };
const completed = { ...queued, status: "succeeded", result: { summary: "완성된 답변", recommendations: [{ taskId: "task-1", reason: "가장 먼저 할 일입니다." }], safetyWarnings: [] } };
function app() {
  return createElement(AgentChatProvider, null, createElement(Fragment, null, createElement(AgentChatLauncher), createElement(AgentChatPage)));
}
function mockConversations(runs: unknown[] = []) {
  return vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first, second], enabled: true } : { conversation: url.endsWith(second.id) ? second : first, runs })));
}
async function openChat() {
  fireEvent.click(screen.getByRole("button", { name: "BASE와 대화 열기" }));
  return screen.findByRole("textbox", { name: "질문" });
}
async function closeChat() {
  fireEvent.click(screen.getByRole("button", { name: "대화 닫기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); route.pathname = "/tasks"; });

describe("global BASE conversation surfaces", () => {
  it.each(["/games/workspaces/arknights", "/learning/languages/japanese/1"])("keeps one lazy launcher and conversation when moving through %s header", async (pathname) => {
    const fetch = mockConversations();
    vi.stubGlobal("fetch", fetch);
    const user = userEvent.setup();
    const view = render(app());
    const trigger = screen.getByRole("button", { name: "BASE와 대화 열기" });
    expect(trigger).toHaveClass("fixed");
    route.pathname = pathname;
    view.rerender(app());
    expect(screen.getByRole("button", { name: "BASE와 대화 열기" })).toBe(trigger);
    expect(trigger).not.toHaveClass("fixed");
    expect(trigger).not.toHaveClass("hidden");
    expect(trigger).toHaveClass("size-10", "shrink-0");
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.change(await openChat(), { target: { value: "명일방주 대화 초안" } });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    const reads = fetch.mock.calls.length;
    route.pathname = pathname === "/games/workspaces/arknights" ? `${pathname}/settings` : "/learning/languages-other";
    view.rerender(app());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "BASE와 대화 열기" })).toBe(trigger);
    expect(trigger).toHaveClass("fixed");
    route.pathname = pathname;
    view.rerender(app());
    expect(fetch).toHaveBeenCalledTimes(reads);
    expect(await openChat()).toHaveValue("명일방주 대화 초안");
    await user.click(screen.getByRole("button", { name: "대화 닫기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("keeps the nonmodal popup open during background interaction and closes with Escape or the launcher", async () => {
    vi.stubGlobal("fetch", mockConversations());
    const user = userEvent.setup();
    render(createElement(Fragment, null, createElement("button", null, "배경 자료 읽기"), app()));
    await openChat();
    const dialog = screen.getByRole("dialog", { name: "BASE와 대화" });
    expect(dialog).toHaveAttribute("data-slot", "popover-content");
    expect(dialog).not.toHaveAttribute("aria-modal", "true");
    expect(document.querySelector('[data-slot="sheet-overlay"]')).not.toBeInTheDocument();
    const background = screen.getByRole("button", { name: "배경 자료 읽기" });
    await user.click(background);
    expect(background).toHaveFocus();
    fireEvent.wheel(background, { deltaY: 300 });
    expect(dialog).toBeVisible();
    expect(document.body.style.pointerEvents).not.toBe("none");
    await user.click(screen.getByRole("textbox", { name: "질문" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "BASE와 대화 열기" })).toHaveFocus();
    await openChat();
    await user.click(screen.getByRole("button", { name: "BASE와 대화 열기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("switches the compact conversation list back to messages and restores toggle focus", async () => {
    vi.stubGlobal("fetch", mockConversations());
    const user = userEvent.setup();
    render(app());
    await openChat();
    await user.click(screen.getByRole("button", { name: "대화 목록" }));
    expect(screen.getByRole("button", { name: "대화로 돌아가기" })).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: `대화 열기: ${second.title}` }));
    expect(screen.getByRole("dialog", { name: "BASE와 대화" })).toBeVisible();
    expect(screen.getByTestId("conversation-title")).toHaveTextContent(second.title);
    expect(screen.getByRole("button", { name: "대화 목록" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "대화 목록" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("keeps the popup open when a nested deletion confirmation is cancelled", async () => {
    vi.stubGlobal("fetch", mockConversations());
    const user = userEvent.setup();
    render(app());
    await openChat();
    await user.click(screen.getByRole("button", { name: "대화 목록" }));
    const trigger = screen.getByRole("button", { name: `대화 삭제: ${second.title}` });
    await user.click(trigger);
    expect(screen.getByRole("alertdialog")).toHaveTextContent(second.title);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "BASE와 대화" })).toBeVisible();
    expect(trigger).toHaveFocus();
    expect(screen.getByRole("button", { name: "대화로 돌아가기" })).toHaveAttribute("aria-expanded", "true");
  });

  it("loads lazily, retains per-conversation drafts on navigation, and hands off to one page surface", async () => {
    const fetch = mockConversations();
    vi.stubGlobal("fetch", fetch);
    const view = render(app());
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.change(await openChat(), { target: { value: "첫 대화 초안" } });
    fireEvent.click(screen.getByRole("button", { name: "대화 목록" }));
    fireEvent.click(screen.getByRole("button", { name: `대화 열기: ${second.title}` }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "질문" })).toHaveValue(""));
    fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "다른 대화 초안" } });
    await closeChat();
    await waitFor(() => expect(screen.getByRole("button", { name: "BASE와 대화 열기" })).toHaveFocus());
    const hiddenCalls = fetch.mock.calls.length;
    route.pathname = "/knowledge";
    view.rerender(app());
    expect(fetch).toHaveBeenCalledTimes(hiddenCalls);
    expect(await openChat()).toHaveValue("다른 대화 초안");
    expect(screen.getByTestId("conversation-title")).toHaveTextContent(second.title);
    fireEvent.click(screen.getByRole("link", { name: "전체 화면으로 열기" }));
    route.pathname = "/chat";
    view.rerender(app());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "BASE와 대화 열기" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "질문" })).toHaveValue("다른 대화 초안");
    expect(document.querySelectorAll("#agent-conversation-prompt")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: `대화 열기: ${first.title}` }));
    await waitFor(() => expect(screen.getByRole("textbox", { name: "질문" })).toHaveValue("첫 대화 초안"));
    route.pathname = "/tasks";
    view.rerender(app());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("keeps a pending send and retry idempotency key through explicit full-page handoff and hidden surfaces", async () => {
    const bodies: unknown[] = [];
    let resolveSend: (response: Response) => void = () => {};
    const reads = mockConversations();
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/turns")) {
        bodies.push(JSON.parse(init!.body as string));
        return new Promise<Response>((resolve) => { resolveSend = resolve; });
      }
      return reads(url);
    }));
    const view = render(app());
    fireEvent.change(await openChat(), { target: { value: "  내 질문  " } });
    fireEvent.click(screen.getByRole("button", { name: "질문 보내기" }));
    expect(bodies).toHaveLength(1);
    fireEvent.click(screen.getByRole("link", { name: "전체 화면으로 열기" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    route.pathname = "/chat";
    view.rerender(app());
    const input = await screen.findByRole("textbox", { name: "질문" });
    expect(input).toHaveValue("  내 질문  ");
    expect(input).toBeDisabled();
    expect(screen.getByRole("button", { name: "질문 보내기" })).toBeDisabled();
    await act(async () => resolveSend(Response.json({ error: "RETRY" }, { status: 503 })));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "질문 보내기" }));
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
    // The acceptance can arrive while both chat surfaces are closed.
    route.pathname = "/calendar";
    view.rerender(app());
    await act(async () => resolveSend(Response.json({ run: queued }, { status: 202 })));
    expect(await openChat()).toHaveValue("");
    expect(await screen.findByRole("button", { name: "답변 취소" })).toBeVisible();
    expect(screen.getByRole("list", { name: "대화 메시지" })).toHaveTextContent("내 질문");
    expect(bodies).toHaveLength(2);
  });

  it("preserves a completed refresh when an older send acceptance arrives after surface handoff", async () => {
    let resolveSend: (response: Response) => void = () => {};
    let acceptedOnServer = false;
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => {
      if (url.endsWith("/turns")) return new Promise<Response>((resolve) => { resolveSend = resolve; });
      return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: acceptedOnServer ? [completed] : [] }));
    }));
    const view = render(app());
    fireEvent.change(await openChat(), { target: { value: "내 질문" } });
    fireEvent.click(screen.getByRole("button", { name: "질문 보내기" }));
    await closeChat();
    acceptedOnServer = true;
    route.pathname = "/chat";
    view.rerender(app());
    expect(await screen.findByText("완성된 답변")).toBeVisible();
    expect(screen.getByRole("textbox", { name: "질문" })).toBeDisabled();
    await act(async () => resolveSend(Response.json({ run: queued }, { status: 202 })));
    expect(screen.getByText("완성된 답변")).toBeVisible();
    expect(screen.queryByRole("button", { name: "답변 취소" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "질문" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "질문" })).toBeEnabled();
  });

  it("aborts polling on panel close and immediately refreshes the finished answer on reopen", async () => {
    const intervals = vi.spyOn(globalThis, "setTimeout");
    const cleared = vi.spyOn(globalThis, "clearTimeout");
    let finished = false;
    const fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/runs/")) return new Promise<Response>(() => {});
      return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [finished ? completed : queued] }));
    });
    vi.stubGlobal("fetch", fetch);
    render(app());
    await openChat();
    await screen.findByRole("button", { name: "답변 취소" });
    const timerIndex = intervals.mock.calls.findIndex(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000);
    const timer = intervals.mock.results[timerIndex]!.value;
    await act(async () => (intervals.mock.calls[timerIndex]![0] as () => void)());
    const pollSignal = fetch.mock.calls.at(-1)![1].signal as AbortSignal;
    await closeChat();
    expect(pollSignal.aborted).toBe(true);
    expect(cleared).toHaveBeenCalledWith(timer);
    finished = true;
    await openChat();
    expect(await screen.findByText("완성된 답변")).toBeVisible();
    expect(screen.queryByRole("button", { name: "답변 취소" })).not.toBeInTheDocument();
    // A recommendation for the current route still dismisses the popup.
    fireEvent.click(screen.getByRole("link", { name: "작업 원본 확인" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("aborts an initial read when hidden and lets users retry a list failure", async () => {
    let initial = true;
    const fetch = vi.fn().mockImplementation(() => {
      if (initial) return new Promise<Response>(() => {});
      return Promise.resolve(Response.json({ error: "UNAVAILABLE" }, { status: 503 }));
    });
    vi.stubGlobal("fetch", fetch);
    render(app());
    fireEvent.click(screen.getByRole("button", { name: "BASE와 대화 열기" }));
    await screen.findByRole("status");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    const signal = fetch.mock.calls[0][1].signal as AbortSignal;
    await closeChat();
    expect(signal.aborted).toBe(true);
    initial = false;
    fireEvent.click(screen.getByRole("button", { name: "BASE와 대화 열기" }));
    fireEvent.click(await screen.findByRole("button", { name: "대화 목록 다시 불러오기" }));
    expect(fetch).toHaveBeenCalledTimes(3);
    await screen.findByRole("alert");
  });

  it("closes a panel on ordinary route navigation without reopening it when returning", async () => {
    vi.stubGlobal("fetch", mockConversations());
    const view = render(app());
    fireEvent.change(await openChat(), { target: { value: "이동 후에도 남을 초안" } });
    route.pathname = "/calendar";
    view.rerender(app());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    route.pathname = "/tasks";
    view.rerender(app());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await openChat()).toHaveValue("이동 후에도 남을 초안");
  });
});
