/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationAgent } from "./conversation-agent";
import { useAgentConversation } from "./use-agent-conversation";
function TestConversationAgent() { return createElement(ConversationAgent, { controller: useAgentConversation(true) }); }
const first = { id: "conversation-1", title: "첫 대화", createdAt: "2026-10-18", updatedAt: "2026-10-18" };
const second = { ...first, id: "conversation-2", title: "다른 대화" };
const queued = { id: "run-1", status: "queued", prompt: "내 질문", result: null, context: { tasks: [] } };
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("conversation request lifecycle", () => {
  it("explains shared conversation history and the separate context of a fresh conversation", async () => {
    const fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => Promise.resolve(Response.json(
      init?.method === "POST" ? { conversation: second } : url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: url.endsWith(second.id) ? second : first, runs: url.endsWith(second.id) ? [] : [{ ...queued, status: "cancelled" }] },
    )));
    vi.stubGlobal("fetch", fetch);
    render(createElement(TestConversationAgent));
    await screen.findByText("내 질문", { selector: "p.whitespace-pre-wrap" });
    expect(screen.getByText("페이지를 이동해도 같은 대화의 이전 내용을 이어갑니다. 주제가 바뀌면 새 대화를 시작하세요.")).toBeVisible();
    expect(screen.queryByText(/다른 대화의 이전 내용은 포함되지 않습니다/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "새 대화" }));
    expect(await screen.findByText("이 대화의 첫 질문을 남겨보세요. 다른 대화의 이전 내용은 포함되지 않습니다.")).toBeVisible();
    expect(screen.queryByText("내 질문", { selector: "p.whitespace-pre-wrap" })).not.toBeInTheDocument();
    expect(screen.getByTestId("conversation-title")).toHaveTextContent(second.title);
  });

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
    fireEvent.click(await screen.findByRole("button", { name: `대화 열기: ${second.title}` }));
    await screen.findByText("다른 대화 질문");
    await act(async () => resolveFirst(Response.json({ conversation: first, runs: [{ ...queued, prompt: "늦은 이전 질문" }] })));
    expect(screen.queryByText("늦은 이전 질문")).not.toBeInTheDocument();
    expect(screen.getByText("다른 대화 질문")).toBeVisible();
  });
  it("does not poll while hidden and aborts the visible read on unmount", async () => {
    const intervals = vi.spyOn(globalThis, "setTimeout");
    const cleared = vi.spyOn(globalThis, "clearTimeout");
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
    expect(cleared).toHaveBeenCalledWith(intervals.mock.results[intervals.mock.calls.findIndex(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000)]!.value);
    expect(fetch).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue("visible");
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(fetch).toHaveBeenCalledTimes(3);
    await act(async () => (intervals.mock.calls.findLast(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000)![0] as () => void)());
    const signal = fetch.mock.calls.at(-1)![1].signal as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    expect(cleared).toHaveBeenCalledWith(intervals.mock.results[intervals.mock.calls.findIndex(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000)]!.value);
  });
  it("shows an explicit disabled state without offering new conversations", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ conversations: [], enabled: false })));
    render(createElement(TestConversationAgent));
    await screen.findByText("대화 기능을 준비하고 있습니다. 설정에서 실행 연결을 확인해주세요.");
    expect(screen.queryByRole("button", { name: "새 대화" })).not.toBeInTheDocument();
  });
});

it("merges streamed revisions, falls back on stream failure, and closes the subscription when hidden", async () => {
  const listeners = new Map<string, (event: MessageEvent<string>) => void>();
  const instances: Array<{ close: ReturnType<typeof vi.fn>; onerror: (() => void) | null }> = [];
  class FakeEventSource {
    close = vi.fn();
    onerror: (() => void) | null = null;
    constructor() { instances.push(this); }
    addEventListener(name: string, listener: (event: MessageEvent<string>) => void) { listeners.set(name, listener); }
  }
  vi.stubGlobal("EventSource", FakeEventSource);
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const intervals = vi.spyOn(globalThis, "setTimeout");
  const progressing = { ...queued, generation: 1, progress: { revision: 2, phase: "drafting", draftText: "새 초안" } };
  const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : url.includes("/runs/") ? { run: progressing } : { conversation: first, runs: [queued] })));
  vi.stubGlobal("fetch", fetch);
  render(createElement(TestConversationAgent));
  await screen.findByRole("button", { name: "답변 취소" });
  const emit = (run: unknown) => listeners.get("run")!(new MessageEvent("run", { data: JSON.stringify({ run }) }));
  await act(async () => emit(progressing));
  expect(screen.getByText("새 초안")).toBeVisible();
  await act(async () => emit({ ...progressing, progress: { ...progressing.progress, revision: 1, draftText: "오래된 초안" } }));
  expect(screen.queryByText("오래된 초안")).not.toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(intervals.mock.calls.some(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000)).toBe(false);
  await act(async () => { instances[0].onerror?.(); });
  expect(instances[0].close).toHaveBeenCalledOnce();
  const poll = intervals.mock.calls.find(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000)![0] as () => void;
  await act(async () => { poll(); });
  expect(fetch).toHaveBeenCalledTimes(3);
  visibility.mockReturnValue("hidden");
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  expect(instances[0].close).toHaveBeenCalled();
  const reads = fetch.mock.calls.length;
  await act(async () => emit({ ...progressing, progress: { ...progressing.progress, revision: 3, draftText: "숨겨진 화면 메시지" } }));
  expect(fetch).toHaveBeenCalledTimes(reads);
  expect(screen.queryByText("숨겨진 화면 메시지")).not.toBeInTheDocument();
});

it("prepends older messages without duplicates and allows sending beyond twenty turns", async () => {
  const rows = Array.from({ length: 21 }, (_, index) => ({ ...queued, id: `run-${index + 2}`, prompt: `질문 ${index + 2}`, status: "cancelled" }));
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : url.includes("?before=") ? { conversation: first, runs: [{ ...queued, status: "cancelled", prompt: "가장 오래된 질문" }, rows[0]], olderCursor: null } : { conversation: first, runs: rows, olderCursor: "older" }))));
  render(createElement(TestConversationAgent));
  fireEvent.click(await screen.findByRole("button", { name: "이전 대화 더 보기" }));
  await screen.findByText("가장 오래된 질문");
  expect(screen.getAllByText("질문 2")).toHaveLength(1);
  expect(screen.getByRole("list", { name: "대화 메시지" }).firstElementChild).toHaveTextContent("가장 오래된 질문");
  fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "이어지는 질문" } });
  expect(screen.getByRole("button", { name: "질문 보내기" })).toBeEnabled();
});

it("restores scoped drafts after remount and keeps another user's draft separate", async () => {
  localStorage.clear();
  const key = "life-os:agent-chat:v1:user-a";
  localStorage.setItem(key, JSON.stringify({ selectedId: second.id, drafts: { [second.id]: "저장한 초안" } }));
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first, second], enabled: true } : { conversation: url.endsWith(second.id) ? second : first, runs: [] }))));
  function Persisted({ userId }: { userId: string }) { return createElement(ConversationAgent, { controller: useAgentConversation(true, userId) }); }
  const view = render(createElement(Persisted, { userId: "user-a" }));
  expect(await screen.findByRole("textbox", { name: "질문" })).toHaveValue("저장한 초안");
  fireEvent.change(screen.getByRole("textbox", { name: "질문" }), { target: { value: "변경한 초안" } });
  view.unmount();
  const secondView = render(createElement(Persisted, { userId: "user-a" }));
  expect(await screen.findByRole("textbox", { name: "질문" })).toHaveValue("변경한 초안");
  secondView.unmount();
  render(createElement(Persisted, { userId: "user-b" }));
  expect(await screen.findByRole("textbox", { name: "질문" })).toHaveValue("");
  expect(JSON.parse(localStorage.getItem(key)!).drafts[second.id]).toBe("변경한 초안");
  localStorage.clear();
});

it("keeps drafting when browser storage is unavailable and recovers a deleted selection", async () => {
  localStorage.clear();
  localStorage.setItem("life-os:agent-chat:v1:user-storage", JSON.stringify({ selectedId: "deleted-id", drafts: {} }));
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Storage disabled", "QuotaExceededError"); });
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(url.endsWith("deleted-id") ? Response.json({ error: "NOT_FOUND" }, { status: 404 }) : Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [] }))));
  function Persisted() { return createElement(ConversationAgent, { controller: useAgentConversation(true, "user-storage") }); }
  render(createElement(Persisted));
  const input = await screen.findByRole("textbox", { name: "질문" });
  fireEvent.change(input, { target: { value: "브라우저 저장소 없이도 작성" } });
  expect(input).toHaveValue("브라우저 저장소 없이도 작성");
  expect(screen.getByRole("button", { name: "질문 보내기" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  localStorage.clear();
});

it("keeps new conversation creation reachable when the list is empty", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ conversations: [], enabled: true })));
  render(createElement(TestConversationAgent));
  expect(await screen.findByText("저장된 대화가 없습니다. 새 대화를 시작해보세요.")).toBeVisible();
  expect(screen.getByRole("button", { name: "새 대화" })).toBeEnabled();
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});

it("searches loaded titles, retains selected context, and loads more conversations", async () => {
  const fetch = vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(
    url.includes("?cursor=") ? { conversations: [second], nextCursor: null } : url.endsWith("/conversations") ? { conversations: [first], enabled: true, nextCursor: "more" } : { conversation: first, runs: [] },
  )));
  vi.stubGlobal("fetch", fetch);
  render(createElement(TestConversationAgent));
  const search = await screen.findByRole("textbox", { name: "대화 검색" });
  fireEvent.change(search, { target: { value: "다른" } });
  expect(screen.getByText("검색한 대화가 없습니다.")).toBeVisible();
  expect(screen.getByTestId("conversation-title")).toHaveTextContent(first.title);
  fireEvent.click(screen.getByRole("button", { name: "대화 목록 더 보기" }));
  expect(await screen.findByRole("button", { name: `대화 열기: ${second.title}` })).toBeVisible();
  expect(screen.queryByRole("button", { name: `대화 열기: ${first.title}` })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "새 대화" })).toBeEnabled();
});

it("cancels deletion without a request, confirms once, and restores focus after success", async () => {
  let resolveDelete: (response: Response) => void = () => {};
  const fetch = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
    if (init?.method === "DELETE") return new Promise<Response>((resolve) => { resolveDelete = resolve; });
    return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first, second], enabled: true } : { conversation: first, runs: [] }));
  });
  vi.stubGlobal("fetch", fetch);
  render(createElement(TestConversationAgent));
  const trigger = await screen.findByRole("button", { name: `대화 삭제: ${second.title}` });
  fireEvent.click(trigger);
  expect(screen.getByRole("alertdialog")).toHaveTextContent(second.title);
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(0);
  fireEvent.click(trigger);
  const confirm = screen.getByRole("button", { name: "대화 삭제" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(fetch.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
  expect(confirm).toBeDisabled();
  expect(screen.getByRole("button", { name: `대화 열기: ${second.title}`, hidden: true })).toBeInTheDocument();
  await act(async () => resolveDelete(Response.json({ deleted: true })));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(screen.queryByRole("button", { name: `대화 열기: ${second.title}` })).not.toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "대화 검색" })).toHaveFocus();
});

it("keeps a failed deletion open and the conversation intact", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string, init?: RequestInit) => Promise.resolve(
    init?.method === "DELETE" ? Response.json({ error: "CONFLICT", message: "답변 생성 중인 대화는 삭제할 수 없습니다." }, { status: 409 }) : Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [] }),
  )));
  render(createElement(TestConversationAgent));
  fireEvent.click(await screen.findByRole("button", { name: `대화 삭제: ${first.title}` }));
  fireEvent.click(screen.getByRole("button", { name: "대화 삭제" }));
  expect(await within(screen.getByRole("alertdialog")).findByRole("alert")).toHaveTextContent("답변 생성 중인 대화는 삭제할 수 없습니다.");
  expect(screen.getByRole("alertdialog")).toBeVisible();
  expect(screen.getByRole("button", { name: "대화 삭제" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(await screen.findByRole("button", { name: `대화 열기: ${first.title}` })).toHaveAttribute("aria-current", "true");
});

it.each(["metaKey", "ctrlKey"])("sends with %s + Enter through form submission and blocks repeated or active sends", async (modifier) => {
  let resolveSend: (response: Response) => void = () => {};
  const fetch = vi.fn().mockImplementation((url: string) => {
    if (url.endsWith("/turns")) return new Promise<Response>((resolve) => { resolveSend = resolve; });
    return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [] }));
  });
  vi.stubGlobal("fetch", fetch);
  render(createElement(TestConversationAgent));
  const input = await screen.findByRole("textbox", { name: "질문" });
  const form = input.closest("form")!;
  const requestSubmit = vi.spyOn(form, "requestSubmit");
  fireEvent.change(input, { target: { value: "단축키 질문" } });
  fireEvent.keyDown(input, { key: "Enter", [modifier]: true });
  fireEvent.keyDown(input, { key: "Enter", [modifier]: true });
  expect(requestSubmit).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls.filter(([url]) => url.endsWith("/turns"))).toHaveLength(1);
  await act(async () => resolveSend(Response.json({ run: queued }, { status: 202 })));
  fireEvent.change(input, { target: { value: "답변 중 새 질문" } });
  fireEvent.keyDown(input, { key: "Enter", [modifier]: true });
  expect(requestSubmit).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("button", { name: `대화 삭제: ${first.title}` })).toBeDisabled();
  expect(screen.getByText("답변 생성 중인 대화는 완료하거나 취소한 후 삭제할 수 있습니다.")).toBeVisible();
});

it("preserves plain Enter and ignores IME composition, repeat, and empty shortcuts", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [] }))));
  render(createElement(TestConversationAgent));
  const input = await screen.findByRole("textbox", { name: "질문" });
  const requestSubmit = vi.spyOn(input.closest("form")!, "requestSubmit");
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });
  fireEvent.change(input, { target: { value: "한글 입력" } });
  expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(true);
  fireEvent.keyDown(input, { key: "Enter", metaKey: true, isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true, keyCode: 229 });
  fireEvent.keyDown(input, { key: "Enter", ctrlKey: true, repeat: true });
  expect(requestSubmit).not.toHaveBeenCalled();
  expect(input).toHaveValue("한글 입력");
  expect(screen.getByText(/⌘\/Ctrl \+ Enter로 전송/)).toBeVisible();
});


it("shows expiry as a notice and resumes only through the manual status button", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : url.includes("/runs/") ? { run: queued } : { conversation: first, runs: [queued] })));
  vi.stubGlobal("fetch", fetch);
  render(createElement(TestConversationAgent));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(screen.getByRole("button", { name: "답변 취소" })).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
  expect(screen.getByText("자동 상태 확인을 잠시 멈췄습니다. 나중에 다시 확인해주세요.")).toBeVisible();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  const reads = fetch.mock.calls.filter(([url]) => url.includes("/runs/")).length;
  fireEvent.click(screen.getByRole("button", { name: "실행 상태 다시 확인" }));
  await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
  expect(screen.queryByText("자동 상태 확인을 잠시 멈췄습니다. 나중에 다시 확인해주세요.")).not.toBeInTheDocument();
  expect(fetch.mock.calls.filter(([url]) => url.includes("/runs/"))).toHaveLength(reads + 1);
});
