import { beforeEach, describe, expect, it, vi } from "vitest";
const callbacks = vi.hoisted(() => [] as Array<() => Promise<void>>);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn((callback: () => Promise<void>) => callbacks.push(callback)) }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/calendar/mutations", () => ({ inspectCalendarIntent: vi.fn(), inspectCalendarOrphan: vi.fn(), resolveCalendarIntent: vi.fn(), resolveCalendarOrphan: vi.fn(), processCalendarMutationQueue: vi.fn() }));
import { GET, POST } from "@/app/api/v1/calendar/mutations/[intentId]/route";
import { GET as GET_ORPHAN, POST as POST_ORPHAN } from "@/app/api/v1/calendar/recovery/[eventId]/route";
import { requireUser, AuthenticationError } from "@/modules/auth/session";
import { inspectCalendarIntent, inspectCalendarOrphan, processCalendarMutationQueue, resolveCalendarIntent, resolveCalendarOrphan } from "@/modules/calendar/mutations";
import { PublicHttpError } from "@/lib/errors";
import { revalidatePath } from "next/cache";
const id = "11111111-1111-4111-8111-111111111111";
const context = (value = id) => ({ params: Promise.resolve({ intentId: value, eventId: value }) });
const revision = { expectedUpdatedAt: "2026-10-13T00:00:00.000Z", remoteEtag: "remote-v1" };
const request = (body?: unknown, origin = "http://localhost") => new Request(`http://localhost/api/v1/calendar/mutations/${id}`, { method: body ? "POST" : "GET", headers: { origin, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
beforeEach(() => {
  vi.clearAllMocks(); callbacks.length = 0;
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
});
describe("calendar recovery API boundaries", () => {
  it("authenticates inspection, validates identifiers and rejects foreign mutation origins", async () => {
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await GET(request(), context())).status).toBe(401);
    expect((await GET(request(), context("bad-id"))).status).toBe(400);
    expect((await POST(request({ action: "cancel", ...revision }, "https://foreign.invalid"), context())).status).toBe(401);
    expect(resolveCalendarIntent).not.toHaveBeenCalled();
  });
  it("returns private latest inspections scoped to the session", async () => {
    vi.mocked(inspectCalendarIntent).mockResolvedValue({ id, ...revision, payload: {}, operation: "delete_event", updatedAt: revision.expectedUpdatedAt, remote: null });
    const response = await GET(request(), context());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(inspectCalendarIntent).toHaveBeenCalledExactlyOnceWith("owner", id);
    vi.mocked(inspectCalendarOrphan).mockResolvedValue({ id, localDeleted: false, updatedAt: revision.expectedUpdatedAt, payload: { summary: "일정", startsAt: revision.expectedUpdatedAt, endsAt: "2026-10-13T01:00:00.000Z", allDay: false, timeZone: "Asia/Seoul", description: null, location: null }, remote: null, remoteEtag: null });
    expect((await GET_ORPHAN(request(), context())).status).toBe(200);
    expect(inspectCalendarOrphan).toHaveBeenCalledExactlyOnceWith("owner", id);
  });
  it("requires inspected revisions and preserves conflicts without invalidation", async () => {
    expect((await POST(request({ action: "reapply" }), context())).status).toBe(400);
    vi.mocked(resolveCalendarIntent).mockRejectedValueOnce(new PublicHttpError(409, "REMOTE_CHANGED", "최신 내용을 다시 확인하세요."));
    const response = await POST(request({ action: "reapply", ...revision }), context());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "REMOTE_CHANGED" });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(callbacks).toHaveLength(0);
  });
  it("defers durable queued processing using only the resolved owner and intent", async () => {
    vi.mocked(resolveCalendarIntent).mockResolvedValue({ resolved: true, queued: true });
    const response = await POST(request({ action: "reapply", ...revision }), context());
    expect(await response.json()).toEqual({ resolved: true, queued: true });
    expect(resolveCalendarIntent).toHaveBeenCalledExactlyOnceWith("owner", id, { action: "reapply", ...revision });
    expect(processCalendarMutationQueue).not.toHaveBeenCalled();
    await callbacks[0]();
    expect(processCalendarMutationQueue).toHaveBeenCalledExactlyOnceWith(1, "owner", id);
    const queueId = "22222222-2222-4222-8222-222222222222";
    vi.mocked(resolveCalendarOrphan).mockResolvedValue({ resolved: true, queued: true, queueId });
    expect((await POST_ORPHAN(request({ action: "recreate", ...revision }), context())).status).toBe(200);
    await callbacks[1]();
    expect(processCalendarMutationQueue).toHaveBeenLastCalledWith(1, "owner", queueId);
  });
});
