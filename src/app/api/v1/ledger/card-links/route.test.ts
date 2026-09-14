import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({
  requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {},
}));
vi.mock("@/modules/ledger/repository", () => ({ saveCreditCardImportLink: vi.fn() }));

import { POST } from "@/app/api/v1/ledger/card-links/route";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { saveCreditCardImportLink } from "@/modules/ledger/repository";

beforeEach(() => vi.clearAllMocks());

describe("card import link API boundary", () => {
  const body = { account: "현대카드 9***-****-****-111*", creditCardId: "11111111-1111-4111-8111-111111111111" };
  const request = (input: unknown, origin = "http://localhost") => new Request("http://localhost/api/v1/ledger/card-links", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(input),
  });

  it("rejects foreign origins and unauthenticated callers before writing", async () => {
    expect((await POST(request(body, "https://unrelated.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError());
    expect((await POST(request(body))).status).toBe(401);
    expect(saveCreditCardImportLink).not.toHaveBeenCalled();
  });

  it("uses the session owner and rejects unmasked identities", async () => {
    vi.mocked(requireUser).mockResolvedValue({ id: "owner", timeZone: "Asia/Seoul" } as Awaited<ReturnType<typeof requireUser>>);
    expect((await POST(request({ ...body, account: "현대카드 4111-1111-1111-1111" }))).status).toBe(400);
    expect(saveCreditCardImportLink).not.toHaveBeenCalled();
    vi.mocked(saveCreditCardImportLink).mockResolvedValue({ updatedCount: 2, skippedCount: 1 });
    const response = await POST(request({ ...body, userId: "forged-owner" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updatedCount: 2, skippedCount: 1 });
    expect(saveCreditCardImportLink).toHaveBeenCalledExactlyOnceWith("owner", body);
  });
});
