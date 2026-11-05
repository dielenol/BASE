/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentConversation } from "./use-agent-conversation";
import type { ThinkingContextSelection } from "@/db/schema";

const first = { id: "first", title: "첫 대화", createdAt: "2026-10-18", updatedAt: "2026-10-18" };
const second = { ...first, id: "second", title: "다른 대화" };
const storageKey = "life-os:agent-chat:v1:deletion-test";
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

function responses(deleteResponse: () => Promise<Response>, pageResponse?: () => Promise<Response>) {
  return vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "DELETE") return deleteResponse();
    if (url.includes("?cursor=")) return pageResponse!();
    if (url.endsWith("/conversations")) return Promise.resolve(Response.json({ conversations: [first, second], enabled: true, nextCursor: pageResponse ? "next" : null }));
    return Promise.resolve(Response.json({ conversation: url.endsWith(first.id) ? first : second, runs: [] }));
  });
}

it("keeps thinking conversations separate and retries only the same verified context with the same request", async () => {
  const posts: Array<{ requestId: string; prompt: string; thinkingSelection: ThinkingContextSelection[] }> = [];
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(init.body as string));
      return Promise.resolve(Response.json({ error: "AGENT_WAKE_DEFERRED" }, { status: 503 }));
    }
    return Promise.resolve(Response.json(url.includes("/first?") ? { conversation: first, runs: [] } : { conversations: [first], enabled: true }));
  });
  vi.stubGlobal("fetch", fetch);
  const selection: ThinkingContextSelection[] = [{ thoughtId: "a", revision: "first", mode: "summary" }];
  const { result, rerender } = renderHook(({ verified }: { verified: ThinkingContextSelection[] | null }) =>
    useAgentConversation(true, "thinking-user", { thinkingProjectId: "project", thinkingSelection: verified }),
  { initialProps: { verified: null } as { verified: ThinkingContextSelection[] | null } });
  await waitFor(() => expect(result.current.detail?.conversation.id).toBe(first.id));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/agent/conversations?thinkingProjectId=project",
    "/api/v1/agent/conversations/first?thinkingProjectId=project",
  ]);
  act(() => result.current.setDraft("질문"));
  await act(async () => { await result.current.change("send"); });
  expect(posts).toHaveLength(0);
  rerender({ verified: selection });
  await act(async () => { await result.current.change("send"); });
  await act(async () => { await result.current.change("send"); });
  expect(posts[0]).toMatchObject({ prompt: "질문", thinkingSelection: selection });
  expect(posts[1]).toEqual(posts[0]);
  rerender({ verified: [{ ...selection[0], revision: "second" }] });
  await act(async () => { await result.current.change("send"); });
  expect(posts[2].requestId).not.toBe(posts[0].requestId);
  expect(posts[2].thinkingSelection[0].revision).toBe("second");
  expect(localStorage.getItem("life-os:agent-chat:v1:thinking-user")).toBeNull();
});

describe("conversation deletion state", () => {
  it("refreshes the server title and ordering even when a fallback poll finishes before the detail refresh", async () => {
    const intervals = vi.spyOn(globalThis, "setTimeout");
    const older = { ...second, title: "새 대화", updatedAt: "2026-10-17T01:00:00.000Z" };
    const updated = { ...older, title: "서버에서 정한 대화 제목", updatedAt: "2026-10-19T01:00:00.000Z" };
    let accepted = false;
    let resolveDetail!: (response: Response) => void;
    const run = { id: "new-turn", prompt: "새로운 질문", status: "queued", updatedAt: updated.updatedAt };
    const progress = { ...run, status: "running" };
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "POST") { accepted = true; return Promise.resolve(Response.json({ run })); }
      if (url.endsWith("/conversations")) return Promise.resolve(Response.json({ conversations: [first, older], enabled: true }));
      if (url.includes("/runs/")) return Promise.resolve(Response.json({ run: progress }));
      if (accepted) return new Promise<Response>((resolve) => { resolveDetail = resolve; });
      return Promise.resolve(Response.json({ conversation: url.endsWith(first.id) ? first : older, runs: [] }));
    }));
    const { result } = renderHook(() => useAgentConversation(true));
    await waitFor(() => expect(result.current.detail?.conversation.id).toBe(first.id));
    act(() => result.current.choose(older.id));
    await waitFor(() => expect(result.current.detail?.conversation.id).toBe(older.id));
    act(() => result.current.setDraft(run.prompt));
    await act(async () => { await result.current.change("send"); });
    await waitFor(() => expect(resolveDetail).toBeTypeOf("function"));
    const poll = intervals.mock.calls.find(([, delay]) => typeof delay === "number" && delay > 1_000 && delay <= 2_000)![0] as () => void;
    await act(async () => { poll(); });
    expect(result.current.detail?.runs[0].status).toBe("running");
    await act(async () => { resolveDetail(Response.json({ conversation: updated, runs: [] })); });
    await waitFor(() => expect(result.current.conversations[0]).toEqual(updated));
    expect(result.current.detail?.conversation.title).toBe(updated.title);
    expect(result.current.detail?.runs).toEqual([progress]);
    expect(result.current.draft).toBe("");
  });

  it("keeps loaded messages and the draft when the current conversation is selected again", async () => {
    const fetch = responses(() => Promise.resolve(Response.json({ deleted: true })));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useAgentConversation(true));
    await waitFor(() => expect(result.current.detail?.conversation.id).toBe(first.id));
    act(() => result.current.setDraft("이어 쓰던 질문"));
    const detail = result.current.detail;
    act(() => result.current.choose(first.id));
    expect(result.current.detail).toBe(detail);
    expect(result.current.draft).toBe("이어 쓰던 질문");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("removes only the deleted draft and selects the remaining conversation after server success", async () => {
    localStorage.setItem(storageKey, JSON.stringify({ selectedId: first.id, drafts: { first: "삭제할 초안", second: "남길 초안" } }));
    let resolveDelete!: (response: Response) => void;
    const fetch = responses(() => new Promise((resolve) => { resolveDelete = resolve; }));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useAgentConversation(true, "deletion-test"));
    await waitFor(() => expect(result.current.detail?.conversation.id).toBe(first.id));
    let deleting!: Promise<boolean>;
    act(() => { deleting = result.current.removeConversation(first.id); });
    expect(result.current.pending).toBe(true);
    expect(result.current.conversations).toHaveLength(2);
    expect(result.current.draft).toBe("삭제할 초안");
    await act(async () => { expect(await result.current.removeConversation(first.id)).toBe(false); });
    expect(fetch.mock.calls.filter(([, init]) => init?.method === "DELETE")).toHaveLength(1);
    await act(async () => { resolveDelete(Response.json({ deleted: true, id: first.id })); expect(await deleting).toBe(true); });
    await waitFor(() => expect(result.current.detail?.conversation.id).toBe(second.id));
    expect(result.current.conversations.map((item) => item.id)).toEqual([second.id]);
    expect(result.current.draft).toBe("남길 초안");
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toEqual({ selectedId: second.id, drafts: { second: "남길 초안" } });
  });

  it("keeps the current conversation and draft when deletion fails, then tolerates an already deleted retry", async () => {
    let fail = true;
    vi.stubGlobal("fetch", responses(() => Promise.resolve(fail
      ? Response.json({ error: "AGENT_CONVERSATION_BUSY", message: "답변을 취소한 뒤 삭제해주세요." }, { status: 409 })
      : Response.json({ error: "AGENT_CONVERSATION_NOT_FOUND" }, { status: 404 }))));
    const { result } = renderHook(() => useAgentConversation(true));
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    act(() => result.current.setDraft("유지할 질문"));
    await act(async () => { expect(await result.current.removeConversation(first.id)).toBe(false); });
    expect(result.current.error).toBe("답변을 취소한 뒤 삭제해주세요.");
    expect(result.current.selectedId).toBe(first.id);
    expect(result.current.draft).toBe("유지할 질문");
    expect(result.current.conversations).toHaveLength(2);
    fail = false;
    await act(async () => { expect(await result.current.removeConversation(first.id)).toBe(true); });
    expect(result.current.selectedId).toBe(second.id);
  });

  it("does not revive a deleted row from an older page response and clears the final selection", async () => {
    let resolvePage!: (response: Response) => void;
    vi.stubGlobal("fetch", responses(() => Promise.resolve(Response.json({ deleted: true })), () => new Promise((resolve) => { resolvePage = resolve; })));
    const { result } = renderHook(() => useAgentConversation(true));
    await waitFor(() => expect(result.current.detail).not.toBeNull());
    let paging!: Promise<void>;
    act(() => { paging = result.current.loadMoreConversations(); });
    await act(async () => { await result.current.removeConversation(second.id); });
    expect(result.current.selectedId).toBe(first.id);
    await act(async () => { resolvePage(Response.json({ conversations: [second], nextCursor: null })); await paging; });
    expect(result.current.conversations.map((item) => item.id)).toEqual([first.id]);
    await act(async () => { await result.current.removeConversation(first.id); });
    expect(result.current.conversations).toEqual([]);
    expect(result.current.selectedId).toBe("");
    expect(result.current.detail).toBeNull();
  });

  it("does not send a deletion for the selected active conversation", async () => {
    const fetch = vi.fn((url: string) => Promise.resolve(Response.json(url.endsWith("/conversations")
      ? { conversations: [first], enabled: true }
      : { conversation: first, runs: [{ id: "running", status: "running", prompt: "질문" }] })));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useAgentConversation(true));
    await waitFor(() => expect(result.current.active?.id).toBe("running"));
    await act(async () => { expect(await result.current.removeConversation(first.id)).toBe(false); });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  close = vi.fn();
  onerror: (() => void) | null = null;
  listeners = new Map<string, (event: MessageEvent<string>) => void>();
  constructor() { FakeEventSource.instances.push(this); }
  addEventListener(name: string, listener: (event: MessageEvent<string>) => void) { this.listeners.set(name, listener); }
  emit(name: string, data: unknown = {}) { this.listeners.get(name)?.(new MessageEvent(name, { data: JSON.stringify(data) })); }
}

function activeConversation(readRun?: (init?: RequestInit) => Promise<Response>) {
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const run = { id: "active-turn", status: "running", prompt: "질문", generation: 1, updatedAt: "2026-10-28" };
  const fetch = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes("/runs/")) return readRun?.(init) ?? Promise.resolve(Response.json({ run }));
    return Promise.resolve(Response.json(url.endsWith("/conversations") ? { conversations: [first], enabled: true } : { conversation: first, runs: [run] }));
  });
  vi.stubGlobal("fetch", fetch);
  return { visibility, fetch, run };
}
const flushTimers = (milliseconds = 0) => act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); });

describe("bounded conversation subscriptions", () => {
  it("closes hidden streams and prevents stale errors or rollover timers from reconnecting", async () => {
    vi.useFakeTimers(); const { visibility, fetch } = activeConversation();
    const view = renderHook(() => useAgentConversation(true)); await flushTimers();
    expect(FakeEventSource.instances).toHaveLength(1);
    const original = FakeEventSource.instances[0];
    visibility.mockReturnValue("hidden"); act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(original.close).toHaveBeenCalledOnce();
    act(() => original.onerror?.()); await flushTimers(30_000);
    expect(FakeEventSource.instances).toHaveLength(1); expect(fetch.mock.calls.filter(([url]) => url.includes("/runs/"))).toHaveLength(0);
    visibility.mockReturnValue("visible"); act(() => document.dispatchEvent(new Event("visibilitychange"))); await flushTimers();
    expect(FakeEventSource.instances).toHaveLength(2);
    act(() => FakeEventSource.instances[1].emit("rollover"));
    visibility.mockReturnValue("hidden"); act(() => document.dispatchEvent(new Event("visibilitychange"))); await flushTimers(5_000);
    expect(FakeEventSource.instances).toHaveLength(2);
    view.unmount(); expect(vi.getTimerCount()).toBe(0);
  });

  it("closes EventSource before starting a single fallback and aborts its hidden read", async () => {
    vi.useFakeTimers(); let requestSignal!: AbortSignal;
    const { visibility, fetch } = activeConversation((init) => { requestSignal = init!.signal!; return new Promise(() => {}); });
    const view = renderHook(() => useAgentConversation(true)); await flushTimers();
    const source = FakeEventSource.instances[0];
    act(() => { source.onerror?.(); source.onerror?.(); });
    expect(source.close).toHaveBeenCalledOnce(); await flushTimers(40_000);
    expect(fetch.mock.calls.filter(([url]) => url.includes("/runs/"))).toHaveLength(1); expect(FakeEventSource.instances).toHaveLength(1);
    visibility.mockReturnValue("hidden"); act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(requestSignal.aborted).toBe(true); await flushTimers(40_000);
    expect(fetch.mock.calls.filter(([url]) => url.includes("/runs/"))).toHaveLength(1);
    view.unmount(); expect(vi.getTimerCount()).toBe(0);
  });

  it("counts hidden time toward ten minutes and requires manual retry after expiry", async () => {
    vi.useFakeTimers(); const { visibility, run } = activeConversation();
    const view = renderHook(() => useAgentConversation(true)); await flushTimers();
    await flushTimers(9 * 60_000);
    visibility.mockReturnValue("hidden"); act(() => document.dispatchEvent(new Event("visibilitychange"))); await flushTimers(2 * 60_000);
    expect(view.result.current.observationStopped).toBe(true); expect(view.result.current.error).toBe("");
    visibility.mockReturnValue("visible"); act(() => document.dispatchEvent(new Event("visibilitychange"))); await flushTimers();
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => view.result.current.retry()); await flushTimers();
    expect(view.result.current.observationStopped).toBe(false); expect(FakeEventSource.instances).toHaveLength(2);
    act(() => FakeEventSource.instances[1].emit("run", { run: { ...run, status: "cancelled" } })); await flushTimers();
    expect(view.result.current.active).toBeUndefined(); expect(FakeEventSource.instances[1].close).toHaveBeenCalledOnce();
    view.unmount(); expect(vi.getTimerCount()).toBe(0);
  });

  it("gives a late stream failure only the remaining observation time", async () => {
    vi.useFakeTimers(); const { fetch } = activeConversation();
    const view = renderHook(() => useAgentConversation(true)); await flushTimers(); await flushTimers(590_000);
    act(() => FakeEventSource.instances[0].onerror?.()); await flushTimers(10_000);
    expect(view.result.current.observationStopped).toBe(true);
    const reads = fetch.mock.calls.filter(([url]) => url.includes("/runs/")).length;
    await flushTimers(60_000);
    expect(fetch.mock.calls.filter(([url]) => url.includes("/runs/"))).toHaveLength(reads); expect(reads).toBe(2);
    view.unmount(); expect(vi.getTimerCount()).toBe(0);
  });
});
