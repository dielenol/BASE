import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/search/repository", () => ({ searchWorkspacePage: vi.fn() }));
import { GET } from "@/app/api/v1/search/route";
import { requireUser, AuthenticationError } from "@/modules/auth/session";
import { searchWorkspacePage } from "@/modules/search/repository";
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner", timeZone: "America/Los_Angeles" } as Awaited<ReturnType<typeof requireUser>>);
  vi.mocked(searchWorkspacePage).mockResolvedValue({ results: [], nextOffset: null });
});
describe("search API boundary", () => {
  it("requires authentication and never reads another user from query parameters", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    expect((await GET(new Request("http://localhost/api/v1/search?q=test"))).status).toBe(401);
    expect(searchWorkspacePage).not.toHaveBeenCalled();
  });
  it("validates pagination and kind and preserves results with private uncached metadata", async () => {
    const response = await GET(new Request("http://localhost/api/v1/search?q=%20test%20&type=ledger&offset=30&limit=30&userId=foreign"));
    expect(await response.json()).toEqual({ results: [], nextOffset: null });
    expect(searchWorkspacePage).toHaveBeenCalledExactlyOnceWith("owner", "test", { type: "ledger", offset: 30, limit: 30, timeZone: "America/Los_Angeles" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await GET(new Request("http://localhost/api/v1/search?type=unknown"))).status).toBe(400);
    expect((await GET(new Request("http://localhost/api/v1/search?limit=1000"))).status).toBe(400);
  });
});
