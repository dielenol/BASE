import "fake-indexeddb/auto";

import { openDB } from "idb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adoptLegacyOfflineTask, cancelOfflineSync, discardLegacyOfflineTask, discardOfflineTask,
  flushOfflineTasks, listLegacyOfflineTasks, listOfflineTasks, queueInboxTask, retryOfflineTask,
} from "@/lib/offline-queue";

const owner = "owner";
beforeEach(deleteOfflineDatabase);
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); await deleteOfflineDatabase(); });
const response = (id: string, title = "작업") => new Response(JSON.stringify({ task: { id, title } }), { status: 201 });

describe("offline inbox queue", () => {
  it("scopes durable rows to the owner and reuses the UUID on every request", async () => {
    const item = await queueInboxTask(owner, "작업");
    await queueInboxTask("other", "다른 계정 작업");
    const fetchMock = vi.fn().mockResolvedValue(response("server-1"));
    vi.stubGlobal("fetch", fetchMock);
    expect(await listOfflineTasks(owner)).toHaveLength(1);
    await expect(flushOfflineTasks(owner)).resolves.toEqual({
      synced: [{ queueId: item.id, task: { id: "server-1", title: "작업" } }], sessionExpired: false,
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/tasks", expect.objectContaining({
      headers: { "content-type": "application/json", "x-life-os-user-id": owner },
      body: JSON.stringify({ title: "작업", status: "inbox", clientRequestId: item.id }),
    }));
    expect(await listOfflineTasks(owner)).toEqual([]);
    expect(await listOfflineTasks("other")).toHaveLength(1);
  });

  it("preserves ambiguous success and retries with the same request ID", async () => {
    const item = await queueInboxTask(owner, "불확실한 저장");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 201 })).mockResolvedValueOnce(response("saved", "불확실한 저장"));
    vi.stubGlobal("fetch", fetchMock);
    expect((await flushOfflineTasks(owner)).synced).toEqual([]);
    expect(await listOfflineTasks(owner)).toEqual([expect.objectContaining({ id: item.id, attempts: 1, state: "queued" })]);
    await retryOfflineTask(owner, item.id);
    expect((await flushOfflineTasks(owner)).synced).toHaveLength(1);
    expect(fetchMock.mock.calls[0][1].body).toEqual(fetchMock.mock.calls[1][1].body);
  });

  it.each([
    ["first", "00000000-0000-4000-8000-000000000001", "f0000000-0000-4000-8000-000000000002"],
    ["last", "f0000000-0000-4000-8000-000000000001", "00000000-0000-4000-8000-000000000002"],
  ])("isolates a permanent failure when the failed request sorts %s with tied timestamps", async (_order, failedId, successfulId) => {
    vi.spyOn(Date.prototype, "toISOString").mockReturnValue("2026-10-13T04:00:00.000Z");
    // Cover both key orders so failure cannot block an item after it in the batch.
    const first = await queueInboxTask(owner, "거절될 작업", failedId);
    await queueInboxTask(owner, "정상 작업", successfulId);
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const payload = JSON.parse(init.body as string) as { clientRequestId: string };
      return payload.clientRequestId === first.id
        ? new Response(JSON.stringify({ message: "충돌" }), { status: 409 })
        : response("server-2");
    });
    vi.stubGlobal("fetch", fetchMock);
    expect((await flushOfflineTasks(owner)).synced).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await listOfflineTasks(owner)).toEqual([expect.objectContaining({ id: first.id, state: "failed", lastError: "충돌" })]);
    await discardOfflineTask("other", first.id);
    expect(await listOfflineTasks(owner)).toHaveLength(1);
    await discardOfflineTask(owner, first.id);
    expect(await listOfflineTasks(owner)).toEqual([]);
  });

  it("flushes earlier captures before later timestamps regardless of UUID ordering", async () => {
    vi.spyOn(Date.prototype, "toISOString")
      .mockReturnValueOnce("2026-10-13T04:00:00.000Z")
      .mockReturnValueOnce("2026-10-13T04:00:00.001Z");
    await queueInboxTask(owner, "먼저 저장", "f0000000-0000-4000-8000-000000000001");
    await queueInboxTask(owner, "나중 저장", "00000000-0000-4000-8000-000000000002");
    const titles: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const payload = JSON.parse(init.body as string) as { title: string; clientRequestId: string };
      titles.push(payload.title);
      return response(payload.clientRequestId, payload.title);
    }));
    expect((await flushOfflineTasks(owner)).synced).toHaveLength(2);
    expect(titles).toEqual(["먼저 저장", "나중 저장"]);
  });

  it("stops replay after the session expires and exposes a recoverable error", async () => {
    await queueInboxTask(owner, "첫 작업");
    await queueInboxTask(owner, "두번째 작업");
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    expect((await flushOfflineTasks(owner)).sessionExpired).toBe(true);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await listOfflineTasks(owner)).toEqual([expect.objectContaining({ state: "failed", lastError: expect.stringContaining("원래 계정") }), expect.objectContaining({ state: "queued" })]);
  });

  it("bounds automatic backoff and requires explicit retry after five failures", async () => {
    const item = await queueInboxTask(owner, "연결 대기");
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("network"));
    vi.stubGlobal("fetch", fetchMock);
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    for (let attempt = 1; attempt <= 5; attempt++) {
      await flushOfflineTasks(owner);
      const [row] = await listOfflineTasks(owner);
      expect(row.attempts).toBe(attempt);
      if (attempt < 5) {
        expect(row.nextAttemptAt! - now).toBeLessThanOrEqual(300_000);
        await flushOfflineTasks(owner);
        expect(fetchMock).toHaveBeenCalledTimes(attempt);
        now = row.nextAttemptAt!;
      }
    }
    expect((await listOfflineTasks(owner))[0].state).toBe("failed");
    await flushOfflineTasks(owner);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    await retryOfflineTask(owner, item.id);
    expect((await listOfflineTasks(owner))[0]).toMatchObject({ attempts: 0, state: "queued" });
  });

  it("deduplicates simultaneous owner flushes", async () => {
    await queueInboxTask(owner, "한 번만 생성");
    let release!: (value: Response) => void;
    const fetchMock = vi.fn().mockReturnValue(new Promise<Response>((resolve) => { release = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const first = flushOfflineTasks(owner);
    expect(flushOfflineTasks(owner)).toBe(first);
    release(response("one"));
    expect((await first).synced).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("preserves old unscoped rows until explicit adoption", async () => {
    const db = await openDB("life-os-offline", 1, { upgrade(database) { database.createObjectStore("outbox", { keyPath: "id" }); } });
    await db.put("outbox", { id: "old", type: "task", createdAt: "2026-01-01", payload: { title: "이전 작업", status: "inbox" } });
    db.close();
    const fetchMock = vi.fn().mockResolvedValue(response("legacy"));
    vi.stubGlobal("fetch", fetchMock);
    expect((await flushOfflineTasks(owner)).synced).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await listLegacyOfflineTasks()).toHaveLength(1);
    await adoptLegacyOfflineTask(owner, "old");
    expect(await listLegacyOfflineTasks()).toEqual([]);
    expect(await listOfflineTasks("other")).toEqual([]);
    expect((await listOfflineTasks(owner))[0].payload).toMatchObject({ title: "이전 작업", clientRequestId: expect.stringMatching(/^[\da-f-]{36}$/) });
    await discardLegacyOfflineTask("old");
  });

  it("does not resurrect work discarded during a failed in-flight request", async () => {
    const item = await queueInboxTask(owner, "삭제할 작업");
    let release!: (value: Response) => void;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise<Response>((resolve) => { release = resolve; })));
    const flush = flushOfflineTasks(owner);
    await discardOfflineTask(owner, item.id);
    release(new Response(null, { status: 503 }));
    await flush;
    expect(await listOfflineTasks(owner)).toEqual([]);
  });

  it("canceling on sign-out preserves unresolved owner rows", async () => {
    await queueInboxTask(owner, "로그아웃 대기");
    vi.stubGlobal("fetch", vi.fn().mockImplementation((_url, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })));
    const flush = flushOfflineTasks(owner);
    // Wait for the request to install its abort listener.
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    cancelOfflineSync(owner);
    expect((await flush).synced).toEqual([]);
    expect(await listOfflineTasks(owner)).toHaveLength(1);
  });

  it("reports a blocked upgrade while preserving the old queue", async () => {
    const db = await openDB("life-os-offline", 1, { upgrade(database) { database.createObjectStore("outbox", { keyPath: "id" }); } });
    await db.put("outbox", { id: "blocked-old", type: "task", createdAt: "2026-01-01", payload: { title: "닫지 않은 탭의 작업", status: "inbox" } });
    await expect(listOfflineTasks(owner)).rejects.toThrow("이전 버전");
    db.close();
    await expect(listLegacyOfflineTasks()).resolves.toEqual([expect.objectContaining({ id: "blocked-old" })]);
  });

  it("rejects an empty owner before opening a queue", async () => {
    await expect(queueInboxTask("", "작업")).rejects.toThrow("계정");
    await expect(listOfflineTasks("")).rejects.toThrow("계정");
    expect(() => flushOfflineTasks("")).toThrow("계정");
  });
});

function deleteOfflineDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase("life-os-offline");
    request.addEventListener("success", () => resolve(), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
    request.addEventListener("blocked", () => reject(new Error("Offline database deletion was blocked.")), { once: true });
  });
}
