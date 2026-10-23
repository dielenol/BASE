import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/calendar", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/modules/fgo/calendar")>(), getFgoCalendar: vi.fn(),
}));

import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getFgoCalendar } from "@/modules/fgo/calendar";

import { GET } from "./route";

const request = (query = "region=KR&month=2026-10") => new Request(`http://localhost/api/v1/fgo/calendar?${query}`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
});

describe("authenticated FGO calendar API", () => {
  it("authenticates before parsing or fetching data and keeps errors private", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    const response = await GET(request("region=bad&month=bad"));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(getFgoCalendar).not.toHaveBeenCalled();
  });

  it.each(["region=KR", "month=2026-10", "region=NA&month=2026-10", "region=KR&month=2026-13", "region=KR&month=1999-12", "region=KR&month=2101-01", "region=KR&month=2026-1", "region=KR&month=2026-10&month=2026-11", "region=KR&month=2026-10&region=JP", "region=KR&month=2026-10&url=https://evil.test"])("rejects invalid query %s without upstream access", async (query) => {
    const response = await GET(request(query));
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(getFgoCalendar).not.toHaveBeenCalled();
  });

  it("returns the direct calendar contract for the validated region and month", async () => {
    const data = { region: "JP" as const, month: "2026-10", fetchedAt: "2026-10-23T00:00:00.000Z", entries: [], notice: "게임 데이터" };
    vi.mocked(getFgoCalendar).mockResolvedValue(data);
    const response = await GET(request("region=JP&month=2026-10"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(data);
    expect(getFgoCalendar).toHaveBeenCalledExactlyOnceWith("JP", "2026-10");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("preserves a recoverable upstream failure and private caching", async () => {
    vi.mocked(getFgoCalendar).mockRejectedValue(new PublicHttpError(502, "FGO_DATA_UNAVAILABLE", "일정 없음"));
    const response = await GET(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: "FGO_DATA_UNAVAILABLE" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
