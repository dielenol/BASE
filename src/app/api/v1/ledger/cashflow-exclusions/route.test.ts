import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({
  requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {},
}));
vi.mock("@/modules/ledger/repository", () => ({ updateCashflowExclusions: vi.fn() }));

import { DELETE, PATCH } from "@/app/api/v1/ledger/cashflow-exclusions/route";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { updateCashflowExclusions } from "@/modules/ledger/repository";

beforeEach(() => vi.clearAllMocks());

describe("cash-flow exclusion API boundary", () => {
  const key = "ledger-hyundai-0123abcd-2026-08-10";
  const other = "ledger-rent-2026-08-25";
  const request = (method: "PATCH" | "DELETE", input?: unknown, origin = "http://localhost") =>
    new Request("http://localhost/api/v1/ledger/cashflow-exclusions", {
      method, headers: { origin, "content-type": "application/json" },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    });
  const signIn = () => vi.mocked(requireUser)
    .mockResolvedValue({ id: "owner", timeZone: "Asia/Seoul" } as Awaited<ReturnType<typeof requireUser>>);

  it("rejects foreign origins and unauthenticated callers before writing", async () => {
    expect((await PATCH(request("PATCH", { add: [key] }, "https://unrelated.invalid"))).status).toBe(401);
    expect((await DELETE(request("DELETE", undefined, "https://unrelated.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    expect((await PATCH(request("PATCH", { add: [key] }))).status).toBe(401);
    expect((await DELETE(request("DELETE"))).status).toBe(401);
    expect(updateCashflowExclusions).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { add: [], remove: [] },
    { add: ["available-plan"] },
    { add: [key], remove: [key] },
    { add: [key], userId: "forged-owner" },
    { add: key },
  ])("rejects the invalid change %j", async (input) => {
    signIn();
    expect((await PATCH(request("PATCH", input))).status).toBe(400);
    expect(updateCashflowExclusions).not.toHaveBeenCalled();
  });

  it("applies a delta for the session owner on the owner's local date", async () => {
    signIn();
    vi.mocked(updateCashflowExclusions).mockResolvedValue([key]);
    const response = await PATCH(request("PATCH", { add: [key], remove: [other] }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ exclusions: [key] });
    expect(updateCashflowExclusions).toHaveBeenCalledExactlyOnceWith(
      "owner", { add: [key], remove: [other] }, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
  });

  it("clears every exclusion of the session owner", async () => {
    signIn();
    vi.mocked(updateCashflowExclusions).mockResolvedValue([]);
    const response = await DELETE(request("DELETE"));

    expect(await response.json()).toEqual({ exclusions: [] });
    expect(updateCashflowExclusions).toHaveBeenCalledExactlyOnceWith("owner", null, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });
});
