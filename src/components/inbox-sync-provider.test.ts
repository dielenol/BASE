/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { openDB } from "idb";
import { createElement as h, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InboxSyncProvider, useInboxSync } from "@/components/inbox-sync-provider";
import { flushOfflineTasks, listOfflineTasks, queueInboxTask, type OfflineInboxTask } from "@/lib/offline-queue";

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
let context!: ReturnType<typeof useInboxSync>;
function Probe() {
  const value = useInboxSync();
  useEffect(() => { context = value; }, [value]);
  return h("div", null, h("output", { "aria-label": "대기 수" }, value.pendingCount), ...value.pendingTasks.map((task) => h("span", { key: task.clientId }, `${task.title}:${task.state}`)));
}
function provider(userId: string) { return h(InboxSyncProvider, { userId, children: h(Probe) }); }
function deleteDb() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("life-os-offline");
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); request.onblocked = () => reject(new Error("blocked"));
  });
}
beforeEach(async () => { router.refresh.mockClear(); await deleteDb(); });
afterEach(async () => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); await deleteDb(); });

function savedTask(id: string, title = id) {
  return new Response(JSON.stringify({ task: { id, title } }), { status: 201 });
}

async function waitForWork(assertion: () => void) {
  await act(async () => { await vi.waitFor(assertion, { interval: 10 }); });
}

function failQueueReads(shouldFail: () => boolean) {
  const getAll = IDBObjectStore.prototype.getAll;
  vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === "user-outbox" && shouldFail()) throw new DOMException("일시적인 저장소 오류", "UnknownError");
    return getAll.apply(this, args);
  });
}

describe("account-aware InboxSyncProvider", () => {
  it("persists before POST and retains the same key after an ambiguous response", async () => {
    const calls: Array<{ title: string; clientRequestId: string }> = [];
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (_url, options: RequestInit) => {
      const payload = JSON.parse(options.body as string);
      calls.push(payload);
      expect((await listOfflineTasks("one"))[0].id).toBe(payload.clientRequestId);
      return calls.length === 1 ? new Response("{}", { status: 201 }) : new Response(JSON.stringify({ task: { id: "server", title: payload.title } }), { status: 201 });
    }));
    render(provider("one"));
    await act(async () => { expect(await context.captureTask("보존할 작업")).toMatchObject({ outcome: "queued" }); });
    expect(screen.getByLabelText("대기 수")).toHaveTextContent("1");
    await act(async () => { await context.retryAll(); });
    expect(calls).toHaveLength(2);
    expect(calls[0].clientRequestId).toBe(calls[1].clientRequestId);
    expect(await listOfflineTasks("one")).toEqual([]);
    expect(screen.getByText("보존할 작업:refreshing")).toBeInTheDocument();
    act(() => context.acknowledgeTasks(["server"]));
    expect(screen.queryByText("보존할 작업:refreshing")).not.toBeInTheDocument();
  });
  it("shows only the current account and keeps the previous account queue after switching", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const view = render(provider("one"));
    await act(async () => { await context.captureTask("첫 계정의 작업"); });
    view.rerender(provider("two"));
    await waitFor(() => expect(screen.getByLabelText("대기 수")).toHaveTextContent("0"));
    expect(screen.queryByText(/첫 계정의 작업/)).not.toBeInTheDocument();
    await act(async () => { await context.captureTask("두번째 계정의 작업"); });
    expect(await listOfflineTasks("one")).toHaveLength(1);
    expect(await listOfflineTasks("two")).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
    view.rerender(provider("one"));
    await waitFor(() => expect(screen.getByText("첫 계정의 작업:queued")).toBeInTheDocument());
    expect(screen.queryByText(/두번째 계정의 작업/)).not.toBeInTheDocument();
  });
  it("preserves permanent failures for recovery and exposes their reason", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "요청 충돌" }), { status: 409 })));
    render(provider("one"));
    await act(async () => { expect(await context.captureTask("충돌할 작업")).toEqual({ outcome: "failed", message: "요청 충돌" }); });
    expect(context.pendingTasks[0]).toMatchObject({ state: "failed", lastError: "요청 충돌", attempts: 1 });
    await act(async () => { await context.discardTask(context.pendingTasks[0].clientId); });
    expect(context.pendingTasks).toEqual([]);
  });

  it("keeps an empty queue idle and keeps its context stable after a foreground check", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const reads = vi.spyOn(IDBObjectStore.prototype, "getAll");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(provider("one"));
    await waitForWork(() => expect(reads).toHaveBeenCalledTimes(2));
    const initialContext = context;

    await act(async () => { await vi.advanceTimersByTimeAsync(60 * 60_000); });
    expect(reads).toHaveBeenCalledTimes(2);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(context).toBe(initialContext);

    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitForWork(() => expect(reads).toHaveBeenCalledTimes(4));
    expect(context).toBe(initialContext);
  });

  it("retries at the stored deadline and stops waking when only failed work remains", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 409 }));
    vi.stubGlobal("fetch", fetchMock);
    await queueInboxTask("one", "예약된 작업");
    await flushOfflineTasks("one");
    const [{ nextAttemptAt }] = await listOfflineTasks("one");
    render(provider("one"));
    await waitForWork(() => expect(vi.getTimerCount()).toBe(1));
    await act(async () => { await vi.advanceTimersByTimeAsync(nextAttemptAt! - Date.now() - 1); });
    expect(fetchMock).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    await waitForWork(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await act(async () => { await vi.waitFor(async () => expect((await listOfflineTasks("one"))[0].state).toBe("failed")); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("recovers from a failed read at a stored deadline without a new sync event", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(savedTask("saved", "저장소 오류 뒤 동기화할 작업"));
    vi.stubGlobal("fetch", fetchMock);
    await queueInboxTask("one", "저장소 오류 뒤 동기화할 작업");
    await flushOfflineTasks("one");
    const [{ nextAttemptAt }] = await listOfflineTasks("one");
    const shouldFail = vi.fn().mockReturnValue(false);
    failQueueReads(shouldFail);
    render(provider("one"));
    await waitForWork(() => expect(vi.getTimerCount()).toBe(1));

    shouldFail.mockReturnValueOnce(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(nextAttemptAt! - Date.now()); });
    await waitForWork(() => expect(shouldFail).toHaveBeenCalledTimes(2));
    expect(context.storageError).toContain("저장소");
    expect(fetchMock).toHaveBeenCalledOnce();

    await act(async () => { await vi.advanceTimersByTimeAsync(2_010); });
    await waitForWork(() => expect(router.refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(context.storageError).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    expect(await listOfflineTasks("one")).toEqual([]);
  });

  it("backs off repeated storage failures and clears recovery on disconnect", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const shouldFail = vi.fn(() => true);
    failQueueReads(shouldFail);
    render(provider("one"));
    await waitForWork(() => expect(shouldFail).toHaveBeenCalledOnce());

    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    expect(shouldFail).toHaveBeenCalledOnce();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_010); });
    await waitForWork(() => expect(shouldFail).toHaveBeenCalledTimes(2));
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    expect(shouldFail).toHaveBeenCalledTimes(2);

    online.mockReturnValue(false);
    act(() => window.dispatchEvent(new Event("offline")));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(shouldFail).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);

    shouldFail.mockReturnValue(false);
    online.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    await waitForWork(() => expect(shouldFail).toHaveBeenCalledTimes(3));
    expect(context.storageError).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits while offline and handles newly written work on reconnect", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const fetchMock = vi.fn().mockResolvedValue(savedTask("saved", "오프라인 작업"));
    vi.stubGlobal("fetch", fetchMock);
    render(provider("one"));
    await act(async () => { await queueInboxTask("one", "오프라인 작업"); });
    await waitFor(() => expect(screen.getByText("오프라인 작업:queued")).toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();

    online.mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(screen.getByText("오프라인 작업:refreshing")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("reconciles writes from another tab for the current account", async () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const reads = vi.spyOn(IDBObjectStore.prototype, "getAll");
    render(provider("one"));
    await waitForWork(() => expect(reads).toHaveBeenCalledTimes(2));

    const db = await openDB("life-os-offline", 2);
    const tab = new BroadcastChannel("life-os-offline-queue");
    try {
      const task = {
        id: "remote", userId: "one", type: "task", createdAt: new Date().toISOString(),
        payload: { title: "다른 탭의 작업", status: "inbox", clientRequestId: "remote" }, attempts: 0, state: "queued",
      } satisfies OfflineInboxTask;
      await db.add("user-outbox", task);
      act(() => tab.postMessage({ type: "write", userId: "two" }));
      act(() => tab.postMessage({ type: "write", userId: "one" }));
      await waitFor(() => expect(screen.getByText("다른 탭의 작업:queued")).toBeInTheDocument());
      expect(reads).toHaveBeenCalledTimes(4);

      await db.delete("user-outbox", ["one", "remote"]);
      online.mockReturnValue(true);
      act(() => tab.postMessage({ type: "flush", userId: "one", saved: true }));
      await waitFor(() => expect(screen.queryByText("다른 탭의 작업:queued")).not.toBeInTheDocument());
      expect(router.refresh).not.toHaveBeenCalled();

      visibility.mockReturnValue("visible");
      act(() => document.dispatchEvent(new Event("visibilitychange")));
      await waitForWork(() => expect(router.refresh).toHaveBeenCalledOnce());
    } finally {
      tab.close();
      db.close();
    }
  });

  it("does not overlap synchronizations when a new task arrives during a request", async () => {
    let release!: (value: Response) => void;
    const fetchMock = vi.fn()
      .mockReturnValueOnce(new Promise<Response>((resolve) => { release = resolve; }))
      .mockResolvedValueOnce(savedTask("second", "두번째 작업"));
    vi.stubGlobal("fetch", fetchMock);
    const reads = vi.spyOn(IDBObjectStore.prototype, "getAll");
    render(provider("one"));
    await act(async () => { await queueInboxTask("one", "첫 작업"); });
    await waitForWork(() => expect(fetchMock).toHaveBeenCalledOnce());
    const readsWhileSending = reads.mock.calls.length;

    await act(async () => { await queueInboxTask("one", "두번째 작업"); });
    act(() => window.dispatchEvent(new Event("online")));
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(reads).toHaveBeenCalledTimes(readsWhileSending);

    act(() => release(savedTask("first", "첫 작업")));
    await waitFor(() => expect(screen.getByText("두번째 작업:refreshing")).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await waitForWork(() => expect(router.refresh).toHaveBeenCalledOnce());
  });

  it.each(["sign-out", "unmount"])("clears the deadline and listeners on %s", async (action) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await queueInboxTask("one", "재시도 대기");
    await flushOfflineTasks("one");
    const reads = vi.spyOn(IDBObjectStore.prototype, "getAll");
    const view = render(provider("one"));
    await waitForWork(() => expect(vi.getTimerCount()).toBe(1));

    act(() => { if (action === "sign-out") context.pauseSync(); else view.unmount(); });
    act(() => window.dispatchEvent(new Event("online")));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(vi.getTimerCount()).toBe(0);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await listOfflineTasks("one")).toHaveLength(1);
  });

  it("pauses an expired session's queued work until a manual retry", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(savedTask("first"))
      .mockResolvedValueOnce(savedTask("second"));
    vi.stubGlobal("fetch", fetchMock);
    await queueInboxTask("one", "첫 작업");
    await queueInboxTask("one", "두번째 작업");
    render(provider("one"));
    await waitForWork(() => expect(fetchMock).toHaveBeenCalledOnce());
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);

    await act(async () => { await context.retryAll(); });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await listOfflineTasks("one")).toEqual([]);
  });

  it("resumes an explicitly adopted legacy task after reauthentication", async () => {
    const db = await openDB("life-os-offline", 1, {
      upgrade(database) { database.createObjectStore("outbox", { keyPath: "id" }); },
    });
    await db.add("outbox", {
      id: "legacy", type: "task", createdAt: "2026-11-01T00:00:00.000Z",
      payload: { title: "이전 버전에 저장한 작업", status: "inbox" },
    });
    db.close();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(savedTask("legacy-saved", "이전 버전에 저장한 작업"));
    vi.stubGlobal("fetch", fetchMock);
    render(provider("one"));
    await act(async () => { expect(await context.captureTask("인증에 실패한 작업")).toMatchObject({ outcome: "failed" }); });
    expect(context.legacyTasks).toHaveLength(1);

    await act(async () => { await context.adoptLegacyTask("legacy"); });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ title: "이전 버전에 저장한 작업" });
    expect(context.legacyTasks).toEqual([]);
    expect(await listOfflineTasks("one")).toEqual([expect.objectContaining({
      payload: expect.objectContaining({ title: "인증에 실패한 작업" }), state: "failed",
    })]);
  });

  it("resumes on a deliberate capture after reauthentication and ignores an older denial from another tab", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const deniedAt = Date.now();
    let authenticated = false;
    const fetchMock = vi.fn(async (_url: string, options: RequestInit) => {
      const { title, clientRequestId } = JSON.parse(options.body as string);
      return authenticated ? savedTask(clientRequestId, title) : new Response(null, { status: 401 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(provider("one"));
    await act(async () => { expect(await context.captureTask("이전 계정 세션 작업")).toMatchObject({ outcome: "failed" }); });
    await act(async () => { await queueInboxTask("one", "자동 동기화 대기"); });

    authenticated = true;
    act(() => window.dispatchEvent(new Event("online")));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(fetchMock).toHaveBeenCalledOnce();

    await act(async () => { expect(await context.captureTask("재로그인 뒤 새 작업")).toEqual({ outcome: "synced" }); });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(await listOfflineTasks("one")).toEqual([expect.objectContaining({
      payload: expect.objectContaining({ title: "이전 계정 세션 작업" }), state: "failed",
    })]);

    const reads = vi.spyOn(IDBObjectStore.prototype, "getAll");
    const tab = new BroadcastChannel("life-os-offline-queue");
    try {
      act(() => tab.postMessage({ type: "flush", userId: "one", saved: false, sessionExpiredAt: deniedAt }));
      await waitForWork(() => expect(reads).toHaveBeenCalledTimes(2));
      await act(async () => { await queueInboxTask("one", "늦은 거절 이후 자동 동기화"); });
      await waitForWork(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    } finally {
      tab.close();
    }
  });
});
