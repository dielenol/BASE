import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/fgo/repository", () => ({ getFgoAccount: vi.fn(), saveFgoAccount: vi.fn() }));

import { GET, PUT } from "@/app/api/v1/fgo/account/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getFgoAccount, saveFgoAccount } from "@/modules/fgo/repository";
import { FGO_ACCOUNT_MAX_BYTES } from "@/modules/fgo/schemas";
import { emptyFgoAccount } from "@/modules/fgo/types";

const account = emptyFgoAccount("KR");
const input = { data: account.data, expectedUpdatedAt: null };
const request = (method: string, body?: unknown, region = "KR", origin = "http://localhost") => new Request(`http://localhost/api/v1/fgo/account?region=${region}`, {
  method, headers: { origin, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
  vi.mocked(getFgoAccount).mockResolvedValue(account);
  vi.mocked(saveFgoAccount).mockResolvedValue(account);
});

describe("FGO account API", () => {
  it("requires authentication and prevents caching even for errors", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    for (const response of [await GET(request("GET")), await PUT(request("PUT", input))]) {
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(getFgoAccount).not.toHaveBeenCalled();
    expect(saveFgoAccount).not.toHaveBeenCalled();
  });

  it("rejects foreign origins before session lookup and save", async () => {
    expect((await PUT(request("PUT", input, "KR", "https://foreign.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    expect(saveFgoAccount).not.toHaveBeenCalled();
  });

  it("validates regions and rejects forged identity, malformed JSON and missing tokens", async () => {
    for (const region of ["", "kr", "NA"]) {
      expect((await GET(request("GET", undefined, region))).status).toBe(400);
      expect((await PUT(request("PUT", input, region))).status).toBe(400);
    }
    expect((await PUT(request("PUT", { ...input, userId: "foreign" }))).status).toBe(400);
    expect((await PUT(request("PUT", { data: account.data }))).status).toBe(400);
    expect((await PUT(new Request("http://localhost/api/v1/fgo/account?region=KR", { method: "PUT", body: "{" }))).status).toBe(400);
    expect((await PUT(request("PUT"))).status).toBe(400);
    expect(saveFgoAccount).not.toHaveBeenCalled();
  });

  it("enforces both declared and streamed byte limits", async () => {
    const declared = request("PUT", input);
    declared.headers.set("content-length", String(FGO_ACCOUNT_MAX_BYTES + 1));
    expect((await PUT(declared)).status).toBe(413);
    const streamed = new Request("http://localhost/api/v1/fgo/account?region=KR", { method: "PUT", body: "x".repeat(FGO_ACCOUNT_MAX_BYTES + 1) });
    expect((await PUT(streamed)).status).toBe(413);
    expect(saveFgoAccount).not.toHaveBeenCalled();
  });

  it("returns direct session-scoped DTOs and private no-store responses", async () => {
    const read = await GET(request("GET"));
    expect(await read.json()).toEqual(account);
    expect(getFgoAccount).toHaveBeenCalledExactlyOnceWith("owner", "KR");
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    const saved = { ...emptyFgoAccount("JP"), updatedAt: "2026-10-23T00:00:00.001Z" };
    vi.mocked(saveFgoAccount).mockResolvedValue(saved);
    const response = await PUT(request("PUT", input, "JP"));
    expect(await response.json()).toEqual(saved);
    expect(saveFgoAccount).toHaveBeenCalledExactlyOnceWith("owner", "JP", input.data, null);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("preserves stale-save conflicts", async () => {
    vi.mocked(saveFgoAccount).mockRejectedValue(new PublicHttpError(409, "FGO_ACCOUNT_CONFLICT", "충돌"));
    const response = await PUT(request("PUT", input));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "FGO_ACCOUNT_CONFLICT" });
  });
});
