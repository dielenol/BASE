import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/event-data", async (original) => ({ ...await original<typeof import("@/modules/fgo/event-data")>(), getFgoEvent: vi.fn(), getFgoEventCe: vi.fn() }));
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getFgoEvent, getFgoEventCe } from "@/modules/fgo/event-data";
import { GET } from "./route";
const request = (query: string) => new Request(`http://localhost/api/v1/fgo/event?${query}`);
beforeEach(() => { vi.clearAllMocks(); vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>); });
describe("private FGO event API", () => {
  it("requires authentication before validating or fetching", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    const response = await GET(request("region=bad"));
    expect(response.status).toBe(401); expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(getFgoEvent).not.toHaveBeenCalled();
  });
  it.each(["region=JP&id=0", "region=JP&id=1&id=2", "region=KR&id=1&equipId=-1", "region=KR&id=1&url=https://evil.test"])('rejects invalid query %s', async (query) => {
    expect((await GET(request(query))).status).toBe(400); expect(getFgoEvent).not.toHaveBeenCalled(); expect(getFgoEventCe).not.toHaveBeenCalled();
  });
  it("routes validated CE requests separately and keeps the response private", async () => {
    const data = { bonuses: [], notice: "개수 보너스만 제공" };
    vi.mocked(getFgoEventCe).mockResolvedValue(data);
    const response = await GET(request("region=KR&id=80520&equipId=9407560"));
    expect(await response.json()).toEqual(data); expect(getFgoEventCe).toHaveBeenCalledExactlyOnceWith("KR", 80520, 9407560);
    expect(getFgoEvent).not.toHaveBeenCalled(); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("routes ordinary event requests to the normalized event loader", async () => {
    vi.mocked(getFgoEvent).mockResolvedValue({ id: 80520 } as Awaited<ReturnType<typeof getFgoEvent>>);
    const response = await GET(request("region=KR&id=80520"));
    expect(response.status).toBe(200); expect(getFgoEvent).toHaveBeenCalledExactlyOnceWith("KR", 80520);
  });
});
