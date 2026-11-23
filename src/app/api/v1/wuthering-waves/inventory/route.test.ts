import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/wuthering-waves/inventory-repository", () => ({ getWuwaInventory: vi.fn(), saveWuwaInventory: vi.fn() }));

import { GET, PUT } from "./route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getWuwaInventory, saveWuwaInventory } from "@/modules/wuthering-waves/inventory-repository";
import { createEmptyWuwaInventory } from "@/modules/wuthering-waves/inventory-state";

const input = { state: createEmptyWuwaInventory(), expectedUpdatedAt: null };
const request = (body: unknown, origin = "http://localhost", extra: Record<string, string> = {}) => new Request("http://localhost/api/v1/wuthering-waves/inventory", {
  method: "PUT", headers: { origin, "content-type": "application/json", ...extra }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
});
describe("manual inventory API boundary", () => {
  it("requires auth for reads/writes and same-origin writes with private errors", async () => {
    const foreign = await PUT(request(input, "https://foreign.invalid"));
    expect(foreign.status).toBe(401); expect(foreign.headers.get("cache-control")).toBe("private, no-store");
    expect(requireUser).not.toHaveBeenCalled();
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError()); expect((await GET()).status).toBe(401);
    vi.mocked(requireUser).mockRejectedValueOnce(new AuthenticationError()); expect((await PUT(request(input))).status).toBe(401);
    expect(saveWuwaInventory).not.toHaveBeenCalled();
  });
  it("uses the session owner and does not write while loading", async () => {
    const inventory = { state: input.state, updatedAt: null };
    vi.mocked(getWuwaInventory).mockResolvedValue(inventory);
    const read = await GET();
    expect(await read.json()).toEqual({ inventory }); expect(read.headers.get("cache-control")).toBe("private, no-store");
    expect(getWuwaInventory).toHaveBeenCalledWith("owner"); expect(saveWuwaInventory).not.toHaveBeenCalled();
    vi.mocked(saveWuwaInventory).mockResolvedValue({ ...inventory, updatedAt: "2026-10-28T00:00:00.000Z" });
    const write = await PUT(request(input));
    expect(write.status).toBe(200); expect(write.headers.get("cache-control")).toBe("private, no-store");
    expect(saveWuwaInventory).toHaveBeenCalledWith("owner", input.state, null);
  });
  it("rejects forged owner/missing CAS/oversized bodies before persistence", async () => {
    for (const malformed of [{ ...input, userId: "forged" }, { state: input.state }, { ...input, state: { ...input.state, unknown: true } }]) {
      expect((await PUT(request(malformed))).status).toBe(400);
    }
    expect((await PUT(request(input, "http://localhost", { "content-length": "4000001" }))).status).toBe(413);
    expect(saveWuwaInventory).not.toHaveBeenCalled();
  });
  it("returns save conflicts without discarding the revision signal", async () => {
    vi.mocked(saveWuwaInventory).mockRejectedValueOnce(new PublicHttpError(409, "WUWA_INVENTORY_CONFLICT", "다시 불러오세요."));
    const response = await PUT(request(input));
    expect(response.status).toBe(409); expect(await response.json()).toMatchObject({ error: "WUWA_INVENTORY_CONFLICT" });
  });
});
