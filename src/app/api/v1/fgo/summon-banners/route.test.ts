import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/summon-advanced-data", async (original) => ({ ...await original<typeof import("@/modules/fgo/summon-advanced-data")>(), getFgoSummonBanners: vi.fn() }));
import { requireUser, AuthenticationError } from "@/modules/auth/session";
import { getFgoSummonBanners } from "@/modules/fgo/summon-advanced-data";
import { GET } from "./route";
beforeEach(() => { vi.clearAllMocks(); vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>); });
describe("summon banner boundary", () => {
  it("requires authentication before external loading", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    const response = await GET(new Request("http://localhost/api/v1/fgo/summon-banners?region=JP"));
    expect(response.status).toBe(401); expect(response.headers.get("cache-control")).toBe("private, no-store"); expect(getFgoSummonBanners).not.toHaveBeenCalled();
  });
  it.each(["region=KR", "region=JP&region=JP", "region=JP&url=https://bad.test"])("rejects unsupported query %s", async (query) => {
    const response = await GET(new Request(`http://localhost/api/v1/fgo/summon-banners?${query}`));
    expect(response.status).toBe(400); expect(response.headers.get("cache-control")).toBe("private, no-store"); expect(getFgoSummonBanners).not.toHaveBeenCalled();
  });
  it("returns JP reference data privately", async () => {
    vi.mocked(getFgoSummonBanners).mockResolvedValue({ sourceRegion: "JP", fetchedAt: "now", banners: [], sourceUrl: "https://example.com" });
    const response = await GET(new Request("http://localhost/api/v1/fgo/summon-banners?region=JP"));
    expect(await response.json()).toMatchObject({ sourceRegion: "JP", banners: [] }); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
