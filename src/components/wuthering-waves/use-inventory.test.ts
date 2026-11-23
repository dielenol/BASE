/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { wuwaCatalog } from "@/modules/wuthering-waves/catalog";
import { createEmptyWuwaInventory, type WuwaInventoryState } from "@/modules/wuthering-waves/inventory-state";
import { useWuwaInventory, wuwaInventoryDraftKey } from "./use-inventory";

const stamp = "2026-10-28T00:00:00.000Z";
const entry = wuwaCatalog.echoes.find((echo) => echo.sonataIds.length)!;
const specimen = { id: "owned-1", echoId: entry.id, setId: entry.sonataIds[0], name: "나의 에코", main: "", role: "", level: 0, tuned: 0, locked: false, stats: {} };
const edited: WuwaInventoryState = { version: 1, echoes: [specimen] };
const response = (state = createEmptyWuwaInventory(), updatedAt: string | null = null) => Response.json({ inventory: { state, updatedAt } });
const deferred = () => { let resolve!: (response: Response) => void; const promise = new Promise<Response>((done) => { resolve = done; }); return { promise, resolve }; };
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("explicit inventory lifecycle", () => {
  it("never fetches on mount, focus, visibility changes or user switches", () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(({ userId }) => useWuwaInventory({ userId }), { initialProps: { userId: "owner" } });
    expect(result.current.loaded).toBe(false);
    window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange"));
    rerender({ userId: "stranger" }); expect(result.current.draft).toEqual(createEmptyWuwaInventory());
    expect(fetch).not.toHaveBeenCalled();
  });
  it("loads and saves explicitly with CAS and blocks concurrent edits/requests", async () => {
    const pending = deferred(); const fetch = vi.fn().mockResolvedValueOnce(response()).mockImplementationOnce(() => pending.promise); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load());
    act(() => result.current.change(edited));
    expect(JSON.parse(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))!).draft).toEqual(edited);
    let saving!: Promise<void>; act(() => { saving = result.current.save(); });
    expect(result.current.saving).toBe(true);
    expect(JSON.parse(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))!).blocked).toBe(true);
    act(() => { result.current.change(createEmptyWuwaInventory()); void result.current.save(); void result.current.load(); });
    expect(fetch).toHaveBeenCalledTimes(2); expect(result.current.draft).toEqual(edited);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ state: edited, expectedUpdatedAt: null });
    await act(async () => { pending.resolve(response(edited, stamp)); await saving; });
    expect(result.current.dirty).toBe(false); expect(result.current.blocked).toBe(false);
    expect(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))).toBeNull();
  });
  it("does not mark unchanged values dirty when object and stat keys are reordered", async () => {
    const server: WuwaInventoryState = { version: 1, echoes: [{ ...specimen, level: 25, tuned: 2, stats: { flatAtk: 50, critRate: 10.5 } }] };
    const fetch = vi.fn().mockResolvedValue(response(server, stamp)); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load());
    const reordered = Object.fromEntries(Object.entries(server.echoes[0]).reverse()) as typeof server.echoes[0];
    act(() => result.current.change({ version: 1, echoes: [{ ...reordered, stats: { critRate: 10.5, flatAtk: 50 } }] }));
    expect(result.current.dirty).toBe(false);
    expect(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))).toBeNull();
    await act(() => result.current.save()); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("accepts a successful JSONB roundtrip with reordered stat keys and can save the next edit", async () => {
    const draft: WuwaInventoryState = { version: 1, echoes: [{ ...specimen, level: 25, tuned: 2, stats: { critRate: 10.5, flatAtk: 50 } }] };
    const server: WuwaInventoryState = { version: 1, echoes: [{ ...draft.echoes[0], stats: { flatAtk: 50, critRate: 10.5 } }] };
    const fetch = vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(response(server, stamp)); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load()); act(() => result.current.change(draft)); await act(() => result.current.save());
    expect(result.current.error).toBe(""); expect(result.current.blocked).toBe(false); expect(result.current.dirty).toBe(false);
    expect(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))).toBeNull();
    const next: WuwaInventoryState = { version: 1, echoes: [{ ...draft.echoes[0], stats: { critRate: 10.5, flatAtk: 51 } }] };
    act(() => result.current.change(next)); expect(result.current.dirty).toBe(true);
    fetch.mockResolvedValueOnce(response(next, "2026-10-28T00:00:00.001Z")); await act(() => result.current.save());
    expect(fetch).toHaveBeenCalledTimes(3); expect(JSON.parse(fetch.mock.calls[2][1].body).expectedUpdatedAt).toBe(stamp);
    expect(result.current.dirty).toBe(false); expect(result.current.blocked).toBe(false);
  });
  it.each(["name", "stat", "missing-zero", "echo-order"])("still blocks a successful HTTP response with mismatched %s content", async (difference) => {
    const first = { ...specimen, level: 25, tuned: 2, stats: { critRate: 10.5, flatAtk: 50, flatHp: 0 } };
    const draft: WuwaInventoryState = { version: 1, echoes: [first, { ...specimen, id: "owned-2" }] };
    const returned = structuredClone(draft);
    if (difference === "name") returned.echoes[0].name = "다른 이름";
    else if (difference === "stat") returned.echoes[0].stats.flatAtk = 51;
    else if (difference === "missing-zero") delete returned.echoes[0].stats.flatHp;
    else returned.echoes.reverse();
    const fetch = vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(response(returned, stamp)); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load()); act(() => result.current.change(draft)); await act(() => result.current.save());
    expect(result.current.blocked).toBe(true); expect(result.current.dirty).toBe(true); expect(result.current.draft).toEqual(draft);
    expect(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))).not.toBeNull();
    await act(() => result.current.save()); expect(fetch).toHaveBeenCalledTimes(2);
  });
  it.each(["lost", "conflict", "invalid"]) ("preserves %s saves and requires explicit comparison before a retry", async (failure) => {
    const fetch = vi.fn().mockResolvedValueOnce(response()); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load()); act(() => result.current.change(edited));
    if (failure === "lost") fetch.mockRejectedValueOnce(new Error("lost response"));
    else if (failure === "conflict") fetch.mockResolvedValueOnce(Response.json({ error: "WUWA_INVENTORY_CONFLICT" }, { status: 409 }));
    else fetch.mockResolvedValueOnce(Response.json({ inventory: {} }));
    await act(() => result.current.save()); expect(result.current.blocked).toBe(true); expect(result.current.draft).toEqual(edited);
    await act(() => result.current.save()); expect(fetch).toHaveBeenCalledTimes(2);
    const server: WuwaInventoryState = { version: 1, echoes: [{ ...specimen, id: "other", name: "서버 에코" }] };
    fetch.mockResolvedValueOnce(response(server, stamp)); await act(() => result.current.load());
    expect(result.current.draft).toEqual(edited); expect(result.current.comparison?.state).toEqual(server);
    await act(() => result.current.save()); expect(fetch).toHaveBeenCalledTimes(3);
    act(() => result.current.retainLocal()); expect(result.current.blocked).toBe(false); expect(result.current.dirty).toBe(true);
    fetch.mockResolvedValueOnce(response(edited, "2026-10-28T00:00:00.001Z")); await act(() => result.current.save());
    expect(JSON.parse(fetch.mock.calls[3][1].body).expectedUpdatedAt).toBe(stamp); expect(result.current.dirty).toBe(false);
  });
  it("manual reload retains dirty input until deliberate server adoption", async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(response())); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load()); act(() => result.current.change(edited)); await act(() => result.current.load());
    expect(result.current.draft).toEqual(edited); expect(result.current.comparison).not.toBeNull();
    act(() => result.current.adoptServer()); expect(result.current.draft).toEqual(createEmptyWuwaInventory());
    expect(result.current.dirty).toBe(false); expect(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))).toBeNull();
  });
  it("restores recoverable user-scoped drafts without an automatic read or silent rebase", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response()); vi.stubGlobal("fetch", fetch);
    const first = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => first.result.current.load()); act(() => first.result.current.change(edited)); first.unmount();
    const restored = renderHook(() => useWuwaInventory({ userId: "owner" }));
    expect(restored.result.current.recovery).toBe(true); expect(restored.result.current.draft).toEqual(createEmptyWuwaInventory());
    act(() => restored.result.current.recover()); expect(restored.result.current.draft).toEqual(edited); expect(restored.result.current.loaded).toBe(false);
    await act(() => restored.result.current.save()); expect(fetch).toHaveBeenCalledTimes(1);
    sessionStorage.setItem(wuwaInventoryDraftKey("other"), "unreadable");
    const other = renderHook(() => useWuwaInventory({ userId: "other" }));
    expect(other.result.current.recoveryValid).toBe(false); act(() => other.result.current.recover());
    expect(sessionStorage.getItem(wuwaInventoryDraftKey("other"))).toBe("unreadable");
    act(() => other.result.current.discardRecovery()); expect(sessionStorage.getItem(wuwaInventoryDraftKey("other"))).toBeNull();
    expect(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))).not.toBeNull();
  });
  it("keeps rejected drafts editable and validates physically impossible stats before sending", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(Response.json({ error: "INVALID_INPUT" }, { status: 400 })); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => result.current.load()); act(() => result.current.change(edited)); await act(() => result.current.save());
    expect(result.current.blocked).toBe(false); expect(result.current.dirty).toBe(true); expect(result.current.draft).toEqual(edited);
    act(() => result.current.change({ version: 1, echoes: [{ ...specimen, stats: { critRate: 1 } }] }));
    await act(() => result.current.save()); expect(result.current.error).toContain("튜닝"); expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("preserves uncertainty after unmount without updating another mounted hook", async () => {
    const pending = deferred(); const fetch = vi.fn().mockResolvedValueOnce(response()).mockImplementationOnce(() => pending.promise); vi.stubGlobal("fetch", fetch);
    const first = renderHook(() => useWuwaInventory({ userId: "owner" }));
    await act(() => first.result.current.load()); act(() => first.result.current.change(edited));
    let saving!: Promise<void>; act(() => { saving = first.result.current.save(); }); first.unmount();
    const second = renderHook(() => useWuwaInventory({ userId: "owner" })); expect(second.result.current.recovery).toBe(true);
    await act(async () => { pending.resolve(response(edited, stamp)); await saving; });
    expect(second.result.current.loaded).toBe(false); expect(second.result.current.recovery).toBe(true);
    expect(JSON.parse(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))!).blocked).toBe(true);
  });
  it("ignores in-flight responses after user changes and preserves uncertain outgoing saves", async () => {
    const pending = deferred(); const fetch = vi.fn().mockResolvedValueOnce(response()).mockImplementationOnce(() => pending.promise); vi.stubGlobal("fetch", fetch);
    const { result, rerender } = renderHook(({ userId }) => useWuwaInventory({ userId }), { initialProps: { userId: "owner" } });
    await act(() => result.current.load()); act(() => result.current.change(edited));
    let saving!: Promise<void>; act(() => { saving = result.current.save(); }); rerender({ userId: "other" });
    await act(async () => { pending.resolve(response(edited, stamp)); await saving; });
    expect(result.current.loaded).toBe(false); expect(result.current.draft).toEqual(createEmptyWuwaInventory());
    expect(JSON.parse(sessionStorage.getItem(wuwaInventoryDraftKey("owner"))!).blocked).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
