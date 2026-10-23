import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/battle-data", async (original) => ({ ...await original<typeof import("@/modules/fgo/battle-data")>(), getFgoBattle: vi.fn() }));
vi.mock("@/modules/fgo/atlas", () => ({ fetchJson: vi.fn() }));
import { requireUser, AuthenticationError } from "@/modules/auth/session";
import { getFgoBattle } from "@/modules/fgo/battle-data";
import { PublicHttpError } from "@/lib/errors";
import { GET } from "./route";
const request = (q: string) => new Request(`http://localhost/api/v1/fgo/battle?${q}`);
beforeEach(() => { vi.clearAllMocks(); vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>); });
describe("FGO battle route", () => {
  it("authenticates before touching upstream and keeps errors private", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    const response = await GET(request("region=JP&servantId=100100")); expect(response.status).toBe(401); expect(response.headers.get("cache-control")).toBe("private, no-store"); expect(getFgoBattle).not.toHaveBeenCalled();
  });
  it("rejects invalid region and zero/path-like IDs", async () => {
    for (const q of ["region=NA&servantId=1", "region=KR&servantId=0", "region=KR&servantId=1&craftEssenceId=../2"]) expect((await GET(request(q))).status).toBe(400);
    expect(getFgoBattle).not.toHaveBeenCalled();
  });
  it("returns directly normalized data and passes optional CE ID", async () => {
    vi.mocked(getFgoBattle).mockResolvedValue({ region: "KR" } as Awaited<ReturnType<typeof getFgoBattle>>);
    const response = await GET(request("region=KR&servantId=100100&craftEssenceId=9400010")); expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("private, no-store"); expect(getFgoBattle).toHaveBeenCalledExactlyOnceWith("KR", 100100, 9400010);
  });
  it("reports upstream failure without cache leakage", async () => {
    vi.mocked(getFgoBattle).mockRejectedValue(new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "no data"));
    const response = await GET(request("region=JP&servantId=100100")); expect(response.status).toBe(502); expect(await response.json()).toMatchObject({ error: "FGO_DATA_UNAVAILABLE" }); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
