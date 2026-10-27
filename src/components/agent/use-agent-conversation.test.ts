/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useAgentConversation } from "./use-agent-conversation";

const first = { id: "first", title: "첫 대화", createdAt: "2026-10-18", updatedAt: "2026-10-18" };
const second = { ...first, id: "second", title: "다른 대화" };
const storageKey = "life-os:agent-chat:v1:deletion-test";
afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function responses(deleteResponse: () => Promise<Response>, pageResponse?: () => Promise<Response>) {
  return vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === "DELETE") return deleteResponse();
    if (url.includes("?cursor=")) return pageResponse!();
    if (url.endsWith("/conversations")) return Promise.resolve(Response.json({ conversations: [first, second], enabled: true, nextCursor: pageResponse ? "next" : null }));
    return Promise.resolve(Response.json({ conversation: url.endsWith(first.id) ? first : second, runs: [] }));
  });
}

describe("conversation deletion state", () => {
  it("refreshes the server title and ordering even when a fallback poll finishes before the detail refresh", async () => {
    const intervals = vi.spyOn(globalThis, "setInterval");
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
    const poll = intervals.mock.calls.find(([, delay]) => delay === 2000)![0] as () => void;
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
