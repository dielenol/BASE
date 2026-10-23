import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/limbus/catalog", () => ({ limbusCatalog: {
  identities: [{ id: "10101", name: "이상", sinnerId: 1, maxUptie: 4 }],
  egos: [], gifts: [{ id: "9001" }], themePacks: [{ id: "1001" }], growth: { levelCap: 65 },
} }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/limbus/repository", () => ({ getLimbusWorkspace: vi.fn(), saveLimbusWorkspace: vi.fn() }));

import { revalidatePath } from "next/cache";
import { GET, PUT } from "@/app/api/v1/limbus/workspace/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { getLimbusWorkspace, saveLimbusWorkspace } from "@/modules/limbus/repository";
import { createEmptyLimbusWorkspace } from "@/modules/limbus/workspace";

const state = createEmptyLimbusWorkspace();
const updatedAt = "2026-10-23T00:00:00.001Z";
const request = (body: unknown = { state, expectedUpdatedAt: null }, origin = "http://localhost") => new Request("http://localhost/api/v1/limbus/workspace", {
  method: "PUT", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
  vi.mocked(getLimbusWorkspace).mockResolvedValue({ state, updatedAt: null });
  vi.mocked(saveLimbusWorkspace).mockResolvedValue({ state, updatedAt });
});

describe("Limbus workspace API boundary", () => {
  it("requires authentication for reads and saves", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    expect((await GET()).status).toBe(401);
    expect((await PUT(request())).status).toBe(401);
    expect(getLimbusWorkspace).not.toHaveBeenCalled();
    expect(saveLimbusWorkspace).not.toHaveBeenCalled();
  });

  it("rejects foreign origins before authentication or mutation", async () => {
    expect((await PUT(request(undefined, "https://foreign.invalid"))).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    expect(saveLimbusWorkspace).not.toHaveBeenCalled();
  });

  it("validates the state, requires optimistic versions and rejects forged ownership", async () => {
    for (const body of [{ state }, { state, expectedUpdatedAt: "wrong" }, { state, expectedUpdatedAt: null, userId: "foreign" }, { state: { ...state, resources: { ...state.resources, thread: -1 } }, expectedUpdatedAt: null }]) {
      expect((await PUT(request(body))).status).toBe(400);
    }
    const malformed = new Request("http://localhost/api/v1/limbus/workspace", { method: "PUT", body: "{" });
    expect((await PUT(malformed)).status).toBe(400);
    expect(saveLimbusWorkspace).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects schema-valid catalog corruption before writing or invalidating", async () => {
    const unknownIdentity = { ...state, ownedIdentities: { missing: { level: 1, uptie: 1 } } };
    const excessiveLevel = { ...state, ownedIdentities: { "10101": { level: 66, uptie: 4 } } };
    const unknownGift = { ...state, run: { id: "run", deckId: null, difficulty: "normal", floor: 1, targetGiftIds: ["missing"], ownedGiftIds: [], floorPacks: {}, notes: "" } };
    for (const corrupt of [unknownIdentity, excessiveLevel, unknownGift]) {
      const response = await PUT(request({ state: corrupt, expectedUpdatedAt: null }));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: "INVALID_LIMBUS_CATALOG_STATE", message: expect.any(String) });
    }
    expect(saveLimbusWorkspace).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns private owner-scoped snapshots and invalidates only successful saves", async () => {
    const read = await GET();
    expect(await read.json()).toEqual({ state, updatedAt: null });
    expect(read.headers.get("cache-control")).toBe("private, no-store");
    expect(getLimbusWorkspace).toHaveBeenCalledExactlyOnceWith("owner");
    expect(revalidatePath).not.toHaveBeenCalled();
    const saved = await PUT(request());
    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toBe("private, no-store");
    expect(await saved.json()).toEqual({ state, updatedAt });
    expect(saveLimbusWorkspace).toHaveBeenCalledExactlyOnceWith("owner", state, null);
    expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/games/workspaces/limbus-company");
  });

  it("preserves stale-write conflicts without invalidating or masking the error", async () => {
    vi.mocked(saveLimbusWorkspace).mockRejectedValue(new PublicHttpError(409, "LIMBUS_WORKSPACE_CONFLICT", "다른 화면에서 변경됨"));
    const response = await PUT(request({ state, expectedUpdatedAt: updatedAt }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "LIMBUS_WORKSPACE_CONFLICT" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
