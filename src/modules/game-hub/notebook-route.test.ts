import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/modules/auth/session", () => ({ requireUser: vi.fn(), AuthenticationError: class AuthenticationError extends Error {} }));
vi.mock("@/modules/game-hub/notebooks", () => ({ ensureWorkspaceNotebook: vi.fn() }));

import { revalidatePath } from "next/cache";
import { POST } from "@/app/api/v1/game-workspaces/[gameKey]/notebook/route";
import { PublicHttpError } from "@/lib/errors";
import { AuthenticationError, requireUser } from "@/modules/auth/session";
import { ensureWorkspaceNotebook } from "@/modules/game-hub/notebooks";

const notebook = { gameId: "11111111-1111-4111-8111-111111111111", homeDocumentId: "22222222-2222-4222-8222-222222222222" };
const context = (gameKey = "limbus-company") => ({ params: Promise.resolve({ gameKey }) });
const request = (origin = "http://localhost", body?: unknown) => new Request("http://localhost/api/v1/game-workspaces/limbus-company/notebook", {
  method: "POST", headers: { origin, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "owner" } as Awaited<ReturnType<typeof requireUser>>);
  vi.mocked(ensureWorkspaceNotebook).mockResolvedValue(notebook);
});

describe("workspace notebook API", () => {
  it("requires an authenticated session", async () => {
    vi.mocked(requireUser).mockRejectedValue(new AuthenticationError());
    expect((await POST(request(), context())).status).toBe(401);
    expect(ensureWorkspaceNotebook).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects foreign origins before authentication and mutation", async () => {
    expect((await POST(request("https://foreign.invalid"), context())).status).toBe(401);
    expect(requireUser).not.toHaveBeenCalled();
    expect(ensureWorkspaceNotebook).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects unknown game keys before mutation", async () => {
    const response = await POST(request(), context("unknown"));
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: "GAME_WORKSPACE_NOT_FOUND" });
    expect(ensureWorkspaceNotebook).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("uses only the session owner and route key, returns a private DTO and invalidates successful writes", async () => {
    const response = await POST(request("http://localhost", { userId: "foreign", gameKey: "rimworld", gameId: "foreign" }), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ notebook });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(ensureWorkspaceNotebook).toHaveBeenCalledExactlyOnceWith("owner", "limbus-company");
    expect(revalidatePath).toHaveBeenCalledTimes(3);
    expect(revalidatePath).toHaveBeenCalledWith("/games/notebooks");
    expect(revalidatePath).toHaveBeenCalledWith("/knowledge");
    expect(revalidatePath).toHaveBeenCalledWith("/games/workspaces/limbus-company");
  });

  it("preserves archived notebook errors without invalidating failed writes", async () => {
    vi.mocked(ensureWorkspaceNotebook).mockRejectedValue(new PublicHttpError(409, "GAME_NOTEBOOK_ARCHIVED", "게임 노트북에서 복원하세요."));
    const response = await POST(request(), context());
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "GAME_NOTEBOOK_ARCHIVED", message: "게임 노트북에서 복원하세요." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
