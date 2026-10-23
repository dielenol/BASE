import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/advanced-data", async (original) => ({ ...await original<typeof import("@/modules/fgo/advanced-data")>(), getFgoAdvanced: vi.fn() }));
import { requireUser, AuthenticationError } from "@/modules/auth/session";
import { getFgoAdvanced } from "@/modules/fgo/advanced-data";
import { GET } from "./route";
beforeEach(() => { vi.clearAllMocks(); vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>); });
describe("advanced catalog boundary", () => {
  it("authenticates before fetching and marks errors private", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    const response = await GET(new Request("http://localhost/api/v1/fgo/advanced?region=KR"));
    expect(response.status).toBe(401); expect(response.headers.get("cache-control")).toBe("private, no-store"); expect(getFgoAdvanced).not.toHaveBeenCalled();
  });
  it.each(["region=CN", "region=KR&region=JP", "region=KR&url=https://bad.test"])("rejects %s", async (query) => {
    expect((await GET(new Request(`http://localhost/api/v1/fgo/advanced?${query}`))).status).toBe(400); expect(getFgoAdvanced).not.toHaveBeenCalled();
  });
  it("returns selected regional data privately", async () => {
    vi.mocked(getFgoAdvanced).mockResolvedValue({ region: "JP", entries: [], notice: "" });
    const response = await GET(new Request("http://localhost/api/v1/fgo/advanced?region=JP"));
    expect(await response.json()).toMatchObject({ region: "JP" }); expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
