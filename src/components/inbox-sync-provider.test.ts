/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createElement as h, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InboxSyncProvider, useInboxSync } from "@/components/inbox-sync-provider";
import { listOfflineTasks } from "@/lib/offline-queue";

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
beforeEach(deleteDb);
afterEach(async () => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); await deleteDb(); });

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
});
