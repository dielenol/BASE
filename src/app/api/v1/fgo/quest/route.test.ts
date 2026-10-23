import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/event-data", async (original) => ({ ...await original<typeof import("@/modules/fgo/event-data")>(), getFgoQuest: vi.fn() }));
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getFgoQuest } from "@/modules/fgo/event-data";
import { GET } from "./route";
const request = (query = "region=KR&id=94141608&phase=1") => new Request(`http://localhost/api/v1/fgo/quest?${query}`);
beforeEach(() => { vi.clearAllMocks(); vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>); });
describe("private FGO quest API", () => {
  it("requires authentication before parsing and returns private errors", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    const response = await GET(request("invalid=1"));
    expect(response.status).toBe(401); expect(response.headers.get("cache-control")).toBe("private, no-store"); expect(getFgoQuest).not.toHaveBeenCalled();
  });
  it.each(["region=KR&id=1", "region=KR&id=1&phase=0", "region=JP&id=1&phase=101", "region=JP&id=1&phase=1&phase=2", "region=NA&id=1&phase=1"])('rejects invalid query %s', async (query) => {
    const response = await GET(request(query)); expect(response.status).toBe(400); expect(getFgoQuest).not.toHaveBeenCalled();
  });
  it("preserves the normalized response contract including actual source region", async () => {
    const data = { region: "KR", sourceRegion: "JP", id: 94141608, phase: 1, waves: [], drops: [] } as unknown as Awaited<ReturnType<typeof getFgoQuest>>;
    vi.mocked(getFgoQuest).mockResolvedValue(data);
    const response = await GET(request());
    expect(await response.json()).toEqual(data); expect(getFgoQuest).toHaveBeenCalledExactlyOnceWith("KR", 94141608, 1); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("returns recoverable upstream failures without public caching", async () => {
    vi.mocked(getFgoQuest).mockRejectedValue(new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "조회 실패"));
    const response = await GET(request()); expect(response.status).toBe(502); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
