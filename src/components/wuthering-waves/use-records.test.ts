/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GameRecord, GameRecordInput } from "@/modules/game-hub/types";
import { createWuwaBuild, toWuwaRecordInput, wuwaRecordInputSchema } from "@/modules/wuthering-waves/records";
import { useWuwaRecords, wuwaDraftKey } from "./use-records";

const stamp = "2026-10-28T00:00:00.000Z";
const saved = (input = createWuwaBuild(), id = crypto.randomUUID()): GameRecord => ({ ...input, id, gameKey: "wuthering-waves", updatedAt: stamp });
const deferred = () => { let resolve!: (response: Response) => void; const promise = new Promise<Response>((done) => { resolve = done; }); return { promise, resolve }; };
const changeTitle = (input: GameRecordInput, title = "수정한 빌드") => ({ ...input, title });
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("manual Wuthering Waves records lifecycle", () => {
  it("uses the initial server snapshot without mount/focus/polling requests", () => {
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const record = saved();
    const { result } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [record], initialError: "초기 오류" }));
    expect(result.current.records).toEqual([record]);
    expect(result.current.error).toBe("초기 오류");
    window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange"));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("writes drafts in the input event and requires explicit recovery", () => {
    const { result, unmount } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    const input = createWuwaBuild();
    act(() => result.current.startNew(input));
    const next = { ...input, fields: { ...input.fields, level: "-" }, title: "미완성 초안" };
    act(() => {
      result.current.change(next);
      expect(JSON.parse(sessionStorage.getItem(wuwaDraftKey("owner"))!).draft).toEqual(next);
    });
    unmount();
    const restored = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    expect(restored.result.current.recovery).toBe(true);
    expect(restored.result.current.draft).toBeNull();
    act(() => restored.result.current.startNew(createWuwaBuild()));
    expect(restored.result.current.draft).toBeNull();
    act(() => restored.result.current.recover());
    expect(restored.result.current.draft).toEqual(next);
    expect(restored.result.current.dirty).toBe(true);
  });

  it("keeps invalid drafts until deliberate discard and isolates user storage", () => {
    sessionStorage.setItem(wuwaDraftKey("owner"), "broken JSON");
    const { result } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    expect(result.current.recoveryValid).toBe(false);
    act(() => result.current.recover());
    expect(sessionStorage.getItem(wuwaDraftKey("owner"))).toBe("broken JSON");
    act(() => result.current.discardRecovery());
    expect(result.current.recovery).toBe(false);
    expect(sessionStorage.getItem(wuwaDraftKey("owner"))).toBeNull();
    sessionStorage.setItem(wuwaDraftKey("other"), "other draft");
    act(() => result.current.startNew(createWuwaBuild()));
    expect(sessionStorage.getItem(wuwaDraftKey("other"))).toBe("other draft");
  });

  it("recovers large valid records together with their full CAS baseline", () => {
    const input = createWuwaBuild();
    input.tables.rotation = Array.from({ length: 30 }, (_, index) => ({ order: String(index + 1), actor: "공명자", action: "가".repeat(4_000) }));
    const record = saved(wuwaRecordInputSchema.parse(input));
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const first = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [record] }));
    const changed = changeTitle(toWuwaRecordInput(record), "큰 기존 기록의 제목 수정");
    act(() => { first.result.current.edit(record); first.result.current.change(changed); });
    const raw = sessionStorage.getItem(wuwaDraftKey("owner"))!;
    expect(raw.length).toBeGreaterThan(220_000);
    expect(JSON.parse(raw).base).toEqual(toWuwaRecordInput(record));
    first.unmount();

    const recovered = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [record] }));
    expect(recovered.result.current.recoveryValid).toBe(true);
    act(() => recovered.result.current.recover());
    expect(recovered.result.current.draft).toEqual(changed);
    expect(recovered.result.current.dirty).toBe(true);
    expect(JSON.parse(sessionStorage.getItem(wuwaDraftKey("owner"))!).expectedUpdatedAt).toBe(record.updatedAt);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("serializes saves, locks edits and uses CAS without refreshing or rereading", async () => {
    const pending = deferred(); const fetch = vi.fn(() => pending.promise); vi.stubGlobal("fetch", fetch);
    const record = saved();
    const { result } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [record] }));
    act(() => { result.current.edit(record); result.current.change(changeTitle(toWuwaRecordInput(record))); });
    let request!: Promise<void>;
    act(() => { request = result.current.save(); });
    expect(result.current.saving).toBe(true);
    const draft = result.current.draft;
    act(() => { result.current.change(changeTitle(draft!, "저장 중 변경")); result.current.close(); result.current.startNew(createWuwaBuild()); });
    await act(async () => { await result.current.save(); await result.current.reload(); });
    expect(result.current.draft).toEqual(draft);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/v1/game-workspaces/wuthering-waves/records/${record.id}`);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ ...draft, expectedUpdatedAt: stamp });
    const response = { ...record, ...draft, updatedAt: "2026-10-28T00:00:01.000Z" };
    await act(async () => { pending.resolve(Response.json({ record: response })); await request; });
    expect(result.current.records).toEqual([response]);
    expect(result.current.dirty).toBe(false);
    expect(sessionStorage.getItem(wuwaDraftKey("owner"))).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps the original CAS after a conflict, reload and recovery", async () => {
    const old = saved(); const newer = { ...old, title: "다른 화면의 제목", updatedAt: "2026-10-28T00:00:02.000Z" };
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ message: "충돌" }, { status: 409 })).mockResolvedValueOnce(Response.json({ records: [newer] }));
    vi.stubGlobal("fetch", fetch);
    const { result, unmount } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [old] }));
    act(() => { result.current.edit(old); result.current.change(changeTitle(toWuwaRecordInput(old))); });
    await act(async () => { await result.current.save(); });
    expect(result.current.error).toContain("다른 화면");
    expect(result.current.draft?.title).toBe("수정한 빌드");
    await act(async () => { await result.current.reload(); });
    expect(result.current.records).toEqual([newer]);
    expect(result.current.draft?.title).toBe("수정한 빌드");
    expect(JSON.parse(sessionStorage.getItem(wuwaDraftKey("owner"))!).expectedUpdatedAt).toBe(stamp);
    unmount();
    const recovered = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [newer] }));
    act(() => recovered.result.current.recover());
    expect(recovered.result.current.error).toContain("이전 저장 기준");
  });

  it("blocks duplicate POST after an uncertain response, then reconciles by clientId", async () => {
    const input = createWuwaBuild();
    const created = saved(input);
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("lost response"))
      .mockResolvedValueOnce(Response.json({ records: [] }))
      .mockResolvedValueOnce(Response.json({ records: [created] }));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    act(() => result.current.startNew(input));
    await act(async () => { await result.current.save(); });
    expect(result.current.createUncertain).toBe(true);
    expect(JSON.parse(sessionStorage.getItem(wuwaDraftKey("owner"))!).createUncertain).toBe(true);
    await act(async () => { await result.current.save(); });
    expect(fetch).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.reload(); });
    expect(result.current.createUncertain).toBe(true);
    await act(async () => { await result.current.reload(); });
    expect(result.current.createUncertain).toBe(false);
    expect(result.current.editingId).toBe(created.id);
    expect(result.current.dirty).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sessionStorage.getItem(wuwaDraftKey("owner"))).toBeNull();
  });

  it("preserves uncertainty across unmount during POST and ignores a late response", async () => {
    const pending = deferred(); const fetch = vi.fn(() => pending.promise); vi.stubGlobal("fetch", fetch);
    const input = createWuwaBuild();
    const first = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    act(() => first.result.current.startNew(input));
    let request!: Promise<void>; act(() => { request = first.result.current.save(); });
    first.unmount();
    const second = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    act(() => second.result.current.recover());
    expect(second.result.current.createUncertain).toBe(true);
    const changed = changeTitle(second.result.current.draft!, "새 화면에서 수정");
    act(() => second.result.current.change(changed));
    const newerRaw = sessionStorage.getItem(wuwaDraftKey("owner"));
    await act(async () => { pending.resolve(Response.json({ record: saved(input) })); await request; });
    expect(sessionStorage.getItem(wuwaDraftKey("owner"))).toBe(newerRaw);
    expect(second.result.current.draft?.title).toBe("새 화면에서 수정");
    await act(async () => { await second.result.current.save(); });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not apply the previous user's late request or storage changes after identity switches", async () => {
    const pending = deferred(); vi.stubGlobal("fetch", vi.fn(() => pending.promise));
    const firstRecord = saved(); const otherRecord = saved(createWuwaBuild({ id: "two", name: "다른 계정" }));
    const { result, rerender } = renderHook(({ userId, initialRecords }) => useWuwaRecords({ userId, initialRecords }), { initialProps: { userId: "first", initialRecords: [firstRecord] } });
    act(() => { result.current.edit(firstRecord); result.current.change(changeTitle(toWuwaRecordInput(firstRecord))); });
    let request!: Promise<void>; act(() => { request = result.current.save(); });
    const firstRaw = sessionStorage.getItem(wuwaDraftKey("first"));
    rerender({ userId: "other", initialRecords: [otherRecord] });
    expect(result.current.records).toEqual([otherRecord]);
    expect(result.current.draft).toBeNull();
    act(() => result.current.startNew(createWuwaBuild()));
    const otherRaw = sessionStorage.getItem(wuwaDraftKey("other"));
    await act(async () => { pending.resolve(Response.json({ record: saved() })); await request; });
    expect(sessionStorage.getItem(wuwaDraftKey("first"))).toBe(firstRaw);
    expect(sessionStorage.getItem(wuwaDraftKey("other"))).toBe(otherRaw);
    expect(result.current.records).toEqual([otherRecord]);
    expect(result.current.saving).toBe(false);
  });

  it("rejects malformed success payloads and retains both records and draft", async () => {
    const old = saved();
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ record: { ...old, gameKey: "arknights" } })).mockResolvedValueOnce(Response.json({ records: [{ ...old, updatedAt: "broken" }] }));
    vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [old] }));
    act(() => { result.current.edit(old); result.current.change(changeTitle(toWuwaRecordInput(old))); });
    await act(async () => { await result.current.save(); });
    expect(result.current.dirty).toBe(true);
    expect(result.current.records).toEqual([old]);
    expect(sessionStorage.getItem(wuwaDraftKey("owner"))).not.toBeNull();
    await act(async () => { await result.current.reload(); });
    expect(result.current.records).toEqual([old]);
    expect(result.current.draft?.title).toBe("수정한 빌드");
    expect(result.current.error).toContain("형식");
  });

  it("does not request invalid drafts and remains usable when session storage is unavailable", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    const { result } = renderHook(() => useWuwaRecords({ userId: "owner", initialRecords: [] }));
    act(() => result.current.startNew(createWuwaBuild()));
    expect(result.current.notice).toContain("보관");
    act(() => result.current.change({ ...result.current.draft!, title: "" }));
    await act(async () => { await result.current.save(); });
    expect(fetch).not.toHaveBeenCalled();
    expect(result.current.dirty).toBe(true);
    expect(result.current.error).toContain("제목");
  });
});
