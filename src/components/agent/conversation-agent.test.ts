/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationAgent } from "./conversation-agent";
import { useAgentConversation } from "./use-agent-conversation";
function TestConversationAgent() { return createElement(ConversationAgent, { controller: useAgentConversation(true) }); }
vi.mock("@/components/ui/searchable-select", () => ({ SearchableSelect: (props: { id: string; value: string; onValueChange: (value: string) => void; options: Array<{ value: string; label: string }> }) => createElement("select", { id: props.id, value: props.value, onChange: (event: { target: { value: string } }) => props.onValueChange(event.target.value) }, props.options.map((option) => createElement("option", { key: option.value, value: option.value }, option.label))) }));
const first = { id: "conversation-1", title: "첫 대화", createdAt: "2026-10-18", updatedAt: "2026-10-18" };
const second = { ...first, id: "conversation-2", title: "다른 대화" };
const queued = { id: "run-1", status: "queued", prompt: "내 질문", result: null, context: { tasks: [] } };
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("conversation request lifecycle", () => {
  it("retains an unaccepted prompt and idempotency key across a failed send, then clears after acceptance", async () => {
    const bodies: Array<{ requestId: string; prompt: string }> = [];
    let resolveSend: (response: Response) => void = () => {};
    const fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/turns")) { bodies.push(JSON.parse(init!.body as string)); return new Promise<Response>((resolve) => { resolveSend = resolve; }); }
      return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [] }));
    });
    vi.stubGlobal("fetch", fetch);
    render(createElement(TestConversationAgent));
    const input = await screen.findByRole("textbox", { name: "질문" });
    fireEvent.change(input, { target: { value: "  내 질문  " } });
    const send = screen.getByRole("button", { name: "질문 보내기" });
    fireEvent.click(send); fireEvent.click(send);
    expect(bodies).toHaveLength(1);
    expect(input).toHaveValue("  내 질문  ");
    await act(async () => resolveSend(Response.json({ error: "RETRY", message: "다시 시도해주세요." }, { status: 503 })));
    await screen.findByRole("alert");
    expect(input).toHaveValue("  내 질문  ");
    fireEvent.click(send);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
    await act(async () => resolveSend(Response.json({ run: queued }, { status: 202 })));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(screen.getByRole("button", { name: "답변 취소" })).toBeVisible();
  });
  it("discards a slow previous conversation response after selecting another conversation", async () => {
    let resolveFirst: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => {
      if (url.endsWith("/conversations")) return Promise.resolve(Response.json({ conversations: [first, second], enabled: true }));
      if (url.endsWith(first.id)) return new Promise<Response>((resolve) => { resolveFirst = resolve; });
      return Promise.resolve(Response.json({ conversation: second, runs: [{ ...queued, id: "run-2", prompt: "다른 대화 질문", status: "cancelled" }] }));
    }));
    render(createElement(TestConversationAgent));
    fireEvent.change(await screen.findByLabelText("대화", { exact: true }), { target: { value: second.id } });
    await screen.findByText("다른 대화 질문");
    await act(async () => resolveFirst(Response.json({ conversation: first, runs: [{ ...queued, prompt: "늦은 이전 질문" }] })));
    expect(screen.queryByText("늦은 이전 질문")).not.toBeInTheDocument();
    expect(screen.getByText("다른 대화 질문")).toBeVisible();
  });
  it("does not poll while hidden and aborts the visible read on unmount", async () => {
    const intervals = vi.spyOn(globalThis, "setInterval");
    const cleared = vi.spyOn(globalThis, "clearInterval");
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const fetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("/runs/")) return new Promise(() => {});
      return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [queued] }));
    });
    vi.stubGlobal("fetch", fetch);
    const view = render(createElement(TestConversationAgent));
    await screen.findByRole("button", { name: "답변 취소" });
    visibility.mockReturnValue("hidden");
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(cleared).toHaveBeenCalledWith(intervals.mock.results.at(-1)!.value);
    expect(fetch).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue("visible");
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(fetch).toHaveBeenCalledTimes(3);
    await act(async () => (intervals.mock.calls.at(-1)![0] as () => void)());
    const signal = fetch.mock.calls.at(-1)![1].signal as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(cleared).toHaveBeenCalledWith(intervals.mock.results.at(-1)!.value);
  });
  it("shows an explicit disabled state without offering new conversations", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ conversations: [], enabled: false })));
    render(createElement(TestConversationAgent));
    await screen.findByText("대화 기능을 준비하고 있습니다. 설정에서 실행 연결을 확인해주세요.");
    expect(screen.queryByRole("button", { name: "새 대화" })).not.toBeInTheDocument();
  });
});
