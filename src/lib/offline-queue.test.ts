import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  flushOfflineTasks,
  listOfflineTasks,
  queueInboxTask,
} from "@/lib/offline-queue";

const DATABASE = "life-os-offline";

beforeEach(async () => {
  await deleteOfflineDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await deleteOfflineDatabase();
});

describe("offline inbox queue", () => {
  it("returns the server task and removes a flushed queue item", async () => {
    const queued = await queueInboxTask("오프라인 작업", "queue-1");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      task: { id: "server-1", title: queued.payload.title },
    }), { status: 201 })));

    await expect(flushOfflineTasks()).resolves.toEqual([{
      queueId: "queue-1",
      task: { id: "server-1", title: "오프라인 작업" },
    }]);
    await expect(listOfflineTasks()).resolves.toEqual([]);
  });

  it("keeps the queue item when the server does not confirm creation", async () => {
    await queueInboxTask("재시도할 작업", "queue-2");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

    await expect(flushOfflineTasks()).resolves.toEqual([]);
    await expect(listOfflineTasks()).resolves.toEqual([
      expect.objectContaining({ id: "queue-2", payload: { title: "재시도할 작업", status: "inbox" } }),
    ]);
  });

  it("deduplicates simultaneous flush attempts", async () => {
    await queueInboxTask("한 번만 생성할 작업", "queue-3");
    let releaseResponse: ((response: Response) => void) | undefined;
    const response = new Promise<Response>((resolve) => {
      releaseResponse = resolve;
    });
    const fetchMock = vi.fn().mockReturnValue(response);
    vi.stubGlobal("fetch", fetchMock);

    const firstFlush = flushOfflineTasks();
    const secondFlush = flushOfflineTasks();
    expect(secondFlush).toBe(firstFlush);

    releaseResponse?.(new Response(JSON.stringify({
      task: { id: "server-3", title: "한 번만 생성할 작업" },
    }), { status: 201 }));
    await expect(firstFlush).resolves.toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function deleteOfflineDatabase() {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE);
    request.addEventListener("success", () => resolve(), { once: true });
    request.addEventListener("error", () => reject(request.error), { once: true });
    request.addEventListener("blocked", () => reject(new Error("Offline database deletion was blocked.")), { once: true });
  });
}
